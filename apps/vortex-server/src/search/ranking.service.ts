import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { assertIdentifier } from '../db/query.service.js';

export interface RankedResult {
  id: string;
  score: number;
  row: Record<string, unknown>;
}

/**
 * RankingService — count-based score ranking (not ML).
 * Orders rows by a numeric column DESC (e.g. view_count, likes, popularity).
 * Supabase parity: simple deterministic ranking for search results.
 */
export class RankingService {
  constructor(private readonly db: Knex) {}

  async search(input: {
    table: string;
    rankColumn: string;
    filter?: { column: string; value: string };
    limit?: number;
    order?: 'asc' | 'desc';
  }): Promise<RankedResult[]> {
    const table = assertIdentifier(input.table, 'Table');
    const rankCol = assertIdentifier(input.rankColumn, 'Column');
    const limit = Math.min(input.limit ?? 20, 100);
    const order = input.order === 'asc' ? 'ASC' : 'DESC';

    let whereClause = '';
    let whereParams: unknown[] = [];
    if (input.filter) {
      const fCol = assertIdentifier(input.filter.column, 'Column');
      whereClause = `WHERE "${fCol}" = ?`;
      whereParams = [input.filter.value];
    }

    const sql = `SELECT *, "${rankCol}"::double precision AS score FROM "${table}" ${whereClause} ORDER BY score ${order} NULLS LAST LIMIT ${limit}`;
    const result = await (whereParams.length ? this.db.raw(sql, whereParams as string[]) : this.db.raw(sql)).catch((err: Error) => {
      if (err.message.includes('does not exist')) throw ApiError.notFound(`Table "${table}" or column "${rankCol}" does not exist`);
      throw err;
    });
    const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String((row as Record<string, unknown>).id ?? ''),
      score: Number((row as Record<string, unknown>).score ?? 0),
      row,
    }));
  }
}
