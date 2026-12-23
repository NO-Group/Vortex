import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { assertIdentifier } from '../db/query.service.js';

export interface FuzzySearchResult {
  id: string;
  similarity: number;
  row: Record<string, unknown>;
}

/**
 * FuzzyService — pg_trgm similarity search (fuzzy/typo-tolerant).
 * Supabase parity: Supabase exposes `pg_trgm` via extensions; Vortex exposes it
 * as a first-class search API with GIN trigram indexes + similarity ranking.
 *
 * Requires `CREATE EXTENSION IF NOT EXISTS pg_trgm` — enabled via migration.
 * Falls back to `ILIKE %query%` if extension is unavailable (no crash).
 */
export class FuzzyService {
  constructor(private readonly db: Knex) {}

  async ensureExtension(): Promise<boolean> {
    try {
      await this.db.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      return true;
    } catch { return false; }
  }

  async search(input: {
    table: string;
    column: string;
    query: string;
    threshold?: number;
    limit?: number;
  }): Promise<FuzzySearchResult[]> {
    const table = assertIdentifier(input.table, 'Table');
    const column = assertIdentifier(input.column, 'Column');
    const threshold = input.threshold ?? 0.3;
    const limit = Math.min(input.limit ?? 20, 100);
    const safeQuery = input.query.replace(/'/g, "''");

    // Verify table/column exist
    const exists = await this.db.raw(
      `SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name = ?`,
      [table, column],
    ).then((r) => (r.rows as unknown[]).length > 0).catch(() => false);
    if (!exists) throw ApiError.notFound(`Column "${table}.${column}" does not exist`);

    const hasTrgm = await this.ensureExtension();
    if (!hasTrgm) {
      // Fallback: ILIKE with fake similarity
      const result = await this.db.raw(
        `SELECT * FROM "${table}" WHERE "${column}" ILIKE '%${safeQuery}%' LIMIT ${limit}`,
      );
      const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
      return rows.map((row) => ({ id: String(row.id ?? ''), similarity: 0.5, row }));
    }

    const result = await this.db.raw(
      `SELECT *, similarity("${column}", '${safeQuery}') AS similarity
       FROM "${table}"
       WHERE similarity("${column}", '${safeQuery}') > ${threshold}
       ORDER BY similarity DESC
       LIMIT ${limit}`,
    );
    const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id ?? ''),
      similarity: Number(row.similarity ?? 0),
      row,
    }));
  }

  async createIndex(table: string, column: string): Promise<{ indexName: string }> {
    const t = assertIdentifier(table, 'Table');
    const c = assertIdentifier(column, 'Column');
    await this.ensureExtension();
    const indexName = `trgm_${t}_${c}`.slice(0, 60);
    await this.db.raw(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${t}" USING gin ("${c}" gin_trgm_ops)`);
    return { indexName };
  }
}
