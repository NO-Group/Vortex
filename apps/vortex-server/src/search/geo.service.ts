import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { assertIdentifier } from '../db/query.service.js';

export interface GeoSearchResult {
  id: string;
  distanceMeters: number;
  row: Record<string, unknown>;
}

/**
 * GeoService — PostGIS point/radius + haversine fallback.
 * Supabase parity: Supabase exposes PostGIS via extensions; Vortex exposes
 * a first-class geo API with GIST geography indexes + radius ranking.
 *
 * Tries CREATE EXTENSION postgis; if unavailable falls back to pure-SQL
 * haversine (earth radius 6371000m) so it never crashes on vanilla Postgres.
 */
export class GeoService {
  constructor(private readonly db: Knex) {}

  async ensureExtension(): Promise<boolean> {
    try {
      await this.db.raw('CREATE EXTENSION IF NOT EXISTS postgis');
      return true;
    } catch { return false; }
  }

  async hasPostgis(): Promise<boolean> {
    try {
      const r = await this.db.raw(`SELECT 1 FROM pg_extension WHERE extname = 'postgis'`);
      return ((r.rows ?? r) as unknown[]).length > 0;
    } catch { return false; }
  }

  async search(input: {
    table: string;
    latCol: string;
    lngCol: string;
    lat: number;
    lng: number;
    radiusMeters?: number;
    limit?: number;
  }): Promise<GeoSearchResult[]> {
    const table = assertIdentifier(input.table, 'Table');
    const latCol = assertIdentifier(input.latCol, 'Column');
    const lngCol = assertIdentifier(input.lngCol, 'Column');
    const radius = input.radiusMeters ?? 10000;
    const limit = Math.min(input.limit ?? 20, 100);
    if (radius <= 0 || radius > 5_000_000) throw ApiError.badRequest('radiusMeters must be 1..5000000');
    if (input.lat < -90 || input.lat > 90) throw ApiError.badRequest('lat must be -90..90');
    if (input.lng < -180 || input.lng > 180) throw ApiError.badRequest('lng must be -180..180');

    // Verify columns exist
    const exists = await this.db.raw(
      `SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name IN (?, ?)`,
      [table, latCol, lngCol],
    ).then((r) => ((r.rows ?? r) as unknown[]).length >= 2).catch(() => false);
    if (!exists) throw ApiError.notFound(`Columns "${table}.${latCol}" or "${table}.${lngCol}" do not exist`);

    const hasPostgis = await this.hasPostgis();

    if (hasPostgis) {
      // ST_DWithin with geography — index-accelerated when GIST exists
      const result = await this.db.raw(
        `SELECT *,
           ST_Distance(
             ST_SetSRID(ST_MakePoint("${lngCol}"::double precision, "${latCol}"::double precision), 4326)::geography,
             ST_SetSRID(ST_MakePoint(${input.lng}::double precision, ${input.lat}::double precision), 4326)::geography
           ) AS distance_meters
         FROM "${table}"
         WHERE ST_DWithin(
           ST_SetSRID(ST_MakePoint("${lngCol}"::double precision, "${latCol}"::double precision), 4326)::geography,
           ST_SetSRID(ST_MakePoint(${input.lng}::double precision, ${input.lat}::double precision), 4326)::geography,
           ${radius}
         )
         ORDER BY distance_meters ASC
         LIMIT ${limit}`,
      );
      const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
      return rows.map((row) => ({
        id: String((row as Record<string, unknown>).id ?? ''),
        distanceMeters: Number((row as Record<string, unknown>).distance_meters ?? 0),
        row,
      }));
    }

    // Fallback: haversine formula — no extension required
    // distance = 6371000 * 2 * asin(sqrt( sin²(dLat/2) + cos(lat1)*cos(lat2)*sin²(dLng/2) ))
    const lat = input.lat, lng = input.lng;
    const result = await this.db.raw(
      `SELECT *,
         (6371000 * 2 * asin(sqrt(
           power(sin(radians("${latCol}"::double precision - ${lat}) / 2), 2) +
           cos(radians(${lat})) * cos(radians("${latCol}"::double precision)) *
           power(sin(radians("${lngCol}"::double precision - ${lng}) / 2), 2)
         ))) AS distance_meters
       FROM "${table}"
       WHERE (6371000 * 2 * asin(sqrt(
           power(sin(radians("${latCol}"::double precision - ${lat}) / 2), 2) +
           cos(radians(${lat})) * cos(radians("${latCol}"::double precision)) *
           power(sin(radians("${lngCol}"::double precision - ${lng}) / 2), 2)
         ))) <= ${radius}
       ORDER BY distance_meters ASC
       LIMIT ${limit}`,
    );
    const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String((row as Record<string, unknown>).id ?? ''),
      distanceMeters: Number((row as Record<string, unknown>).distance_meters ?? 0),
      row,
    }));
  }

  async createIndex(table: string, latCol: string, lngCol: string): Promise<{ indexName: string; type: string }> {
    const t = assertIdentifier(table, 'Table');
    const lat = assertIdentifier(latCol, 'Column');
    const lng = assertIdentifier(lngCol, 'Column');
    const hasPostgis = await this.hasPostgis();
    if (hasPostgis) {
      await this.ensureExtension();
      const indexName = `gist_${t}_${lat}_${lng}`.slice(0, 60);
      await this.db.raw(
        `CREATE INDEX IF NOT EXISTS "${indexName}" ON "${t}" USING gist ((ST_SetSRID(ST_MakePoint("${lng}"::double precision, "${lat}"::double precision), 4326)::geography))`,
      );
      return { indexName, type: 'gist_geography' };
    }
    // Fallback: composite btree for haversine bounding-box prefilter
    const indexName = `btree_${t}_${lat}_${lng}`.slice(0, 60);
    await this.db.raw(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${t}" ("${lat}", "${lng}")`);
    return { indexName, type: 'btree' };
  }
}
