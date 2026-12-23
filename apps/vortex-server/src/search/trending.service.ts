import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { assertIdentifier } from '../db/query.service.js';

export interface TrendingResult {
  group: string;
  count: number;
}

/**
 * TrendingService — simple window count trending (not viral ML).
 * Groups rows by a column and counts within a time window.
 * e.g. most viewed articles in last 24h: groupBy=article_id, timeCol=created_at, windowHours=24
 */
export class TrendingService {
  constructor(private readonly db: Knex) {}

  async search(input: {
    table: string;
    groupBy: string;
    timeColumn?: string;
    windowHours?: number;
    limit?: number;
  }): Promise<TrendingResult[]> {
    const table = assertIdentifier(input.table, 'Table');
    const groupBy = assertIdentifier(input.groupBy, 'Column');
    const limit = Math.min(input.limit ?? 20, 100);
    const windowHours = input.windowHours ?? 24;
    if (windowHours <= 0 || windowHours > 720) throw ApiError.badRequest('windowHours must be 1..720');

    let whereClause = '';
    if (input.timeColumn) {
      const tCol = assertIdentifier(input.timeColumn, 'Column');
      whereClause = `WHERE "${tCol}" >= NOW() - INTERVAL '${windowHours} hours'`;
    }

    const result = await this.db.raw(
      `SELECT "${groupBy}" AS grp, COUNT(*)::int AS cnt FROM "${table}" ${whereClause} GROUP BY "${groupBy}" ORDER BY cnt DESC LIMIT ${limit}`,
    ).catch((err: Error) => {
      if (err.message.includes('does not exist')) throw ApiError.notFound(`Table "${table}" or column does not exist`);
      throw err;
    });
    const rows = (result.rows ?? result) as unknown as Array<{ grp: string; cnt: number }>;
    return rows.map((r) => ({ group: String(r.grp ?? ''), count: Number(r.cnt ?? 0) }));
  }
}
