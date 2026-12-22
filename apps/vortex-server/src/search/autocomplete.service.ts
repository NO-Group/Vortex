import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { assertIdentifier } from '../db/query.service.js';

export interface AutocompleteResult {
  id: string;
  value: string;
  row: Record<string, unknown>;
}

/**
 * AutocompleteService — prefix search (ILIKE 'prefix%') with optional ordering.
 * No ML ranking — results ordered by value length asc (shorter first) then id.
 * Uses btree prefix index when created via createIndex, otherwise seq scan
 * (still fast for small tables; caller should createIndex for large tables).
 */
export class AutocompleteService {
  constructor(private readonly db: Knex) {}

  async search(input: {
    table: string;
    column: string;
    prefix: string;
    limit?: number;
  }): Promise<AutocompleteResult[]> {
    const table = assertIdentifier(input.table, 'Table');
    const column = assertIdentifier(input.column, 'Column');
    const limit = Math.min(input.limit ?? 10, 50);
    const safePrefix = input.prefix.replace(/'/g, "''");

    const exists = await this.db.raw(
      `SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name = ?`,
      [table, column],
    ).then((r) => ((r.rows ?? r) as unknown[]).length > 0).catch(() => false);
    if (!exists) throw ApiError.notFound(`Column "${table}.${column}" does not exist`);

    const result = await this.db.raw(
      `SELECT * FROM "${table}" WHERE "${column}" ILIKE '${safePrefix}%' ORDER BY length("${column}") ASC, "${column}" ASC LIMIT ${limit}`,
    );
    const rows = (result.rows ?? result) as unknown as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String((row as Record<string, unknown>).id ?? ''),
      value: String((row as Record<string, unknown>)[column] ?? ''),
      row,
    }));
  }

  async createIndex(table: string, column: string): Promise<{ indexName: string }> {
    const t = assertIdentifier(table, 'Table');
    const c = assertIdentifier(column, 'Column');
    const indexName = `btree_prefix_${t}_${c}`.slice(0, 60);
    // btree supports prefix LIKE with varchar_pattern_ops
    await this.db.raw(`CREATE INDEX IF NOT EXISTS "${indexName}" ON "${t}" ("${c}" varchar_pattern_ops)`);
    return { indexName };
  }
}
