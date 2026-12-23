import type { HttpClient } from './http.js';
import type { FulltextIndex, FulltextSearchResult } from './types.js';

/**
 * Vortex Full-text Search — PostgreSQL native keyword search.
 *
 * ```ts
 * // Create a full-text index on the articles table
 * await vortex.search.createIndex({
 *   name: 'articles-fts',
 *   tableName: 'articles',
 *   columns: ['title', 'body'],
 *   language: 'english',
 * });
 *
 * // Search
 * const { results } = await vortex.search.fulltext({
 *   tableName: 'articles',
 *   query: 'migration + climate',
 *   limit: 10,
 * });
 *
 * // Natural language search
 * const { results: plain } = await vortex.search.fulltext({
 *   tableName: 'articles',
 *   query: 'articles about renewable energy',
 *   mode: 'plain',
 * });
 *
 * // List indexes
 * const indexes = await vortex.search.listIndexes();
 *
 * // Drop an index
 * await vortex.search.dropIndex('articles-fts');
 * ```
 */
export class Search {
  constructor(private readonly http: HttpClient) {}

  /** Create a full-text GIN index on the specified table columns. */
  async createIndex(input: {
    name: string;
    tableName: string;
    columns: string[];
    language?: string;
  }): Promise<FulltextIndex> {
    const { index } = await this.http.request<{ index: FulltextIndex }>(
      '/v1/search/fulltext/index',
      { method: 'POST', body: input },
    );
    return index;
  }

  /** List all full-text indexes. */
  async listIndexes(): Promise<FulltextIndex[]> {
    const { indexes } = await this.http.request<{ indexes: FulltextIndex[] }>(
      '/v1/search/fulltext/index',
    );
    return indexes;
  }

  /** Drop a full-text index. */
  async dropIndex(name: string): Promise<void> {
    await this.http.request(`/v1/search/fulltext/index/${name}`, { method: 'DELETE' });
  }

  /**
   * Search a table using full-text query.
   *
   * @param input.tableName - Table to search
   * @param input.query - Search query (supports boolean operators: AND, OR, NOT)
   * @param input.columns - Columns to search (defaults to index columns)
   * @param input.language - tsvector language (default: 'english')
   * @param input.limit - Max results (default: 20, max: 100)
   * @param input.mode - 'match' for boolean queries, 'plain' for natural language
   */
  async fulltext(input: {
    tableName: string;
    query: string;
    columns?: string[];
    language?: string;
    limit?: number;
    mode?: 'match' | 'plain';
  }): Promise<{ results: FulltextSearchResult[]; count: number }> {
    return this.http.request<{ results: FulltextSearchResult[]; count: number }>(
      '/v1/search/fulltext',
      { method: 'POST', body: input },
    );
  }

  /**
   * Fuzzy search via pg_trgm similarity — typo-tolerant, ranked.
   * POST /v1/search/fuzzy { table, column, query, threshold?, limit? }
   * Creates GIN trigram index via POST /v1/search/fuzzy/index
   */
  async fuzzy(input: {
    table: string;
    column: string;
    query: string;
    threshold?: number;
    limit?: number;
  }): Promise<{ results: Array<{ id: string; similarity: number; row: Record<string, unknown> }>; count: number }> {
    return this.http.request(
      '/v1/search/fuzzy',
      { method: 'POST', body: input },
    );
  }

  async createFuzzyIndex(input: { table: string; column: string }): Promise<{ indexName: string }> {
    return this.http.request('/v1/search/fuzzy/index', { method: 'POST', body: input });
  }

  /** Geo radius search — PostGIS ST_DWithin + haversine fallback. */
  async geo(input: {
    table: string;
    latCol: string;
    lngCol: string;
    lat: number;
    lng: number;
    radiusMeters?: number;
    limit?: number;
  }): Promise<{ results: Array<{ id: string; distanceMeters: number; row: Record<string, unknown> }>; count: number }> {
    return this.http.request('/v1/search/geo', { method: 'POST', body: input });
  }

  async createGeoIndex(input: { table: string; latCol: string; lngCol: string }): Promise<{ indexName: string; type: string }> {
    return this.http.request('/v1/search/geo/index', { method: 'POST', body: input });
  }

  async autocomplete(input: { table: string; column: string; prefix: string; limit?: number }): Promise<{ results: Array<{ id: string; value: string; row: Record<string, unknown> }>; count: number }> {
    return this.http.request('/v1/search/autocomplete', { method: 'POST', body: input });
  }
  async createAutocompleteIndex(input: { table: string; column: string }): Promise<{ indexName: string }> {
    return this.http.request('/v1/search/autocomplete/index', { method: 'POST', body: input });
  }

  async ranking(input: { table: string; rankColumn: string; filter?: { column: string; value: string }; limit?: number; order?: 'asc' | 'desc' }): Promise<{ results: Array<{ id: string; score: number; row: Record<string, unknown> }>; count: number }> {
    return this.http.request('/v1/search/ranking', { method: 'POST', body: input });
  }

  async trending(input: { table: string; groupBy: string; timeColumn?: string; windowHours?: number; limit?: number }): Promise<{ results: Array<{ group: string; count: number }>; count: number }> {
    return this.http.request('/v1/search/trending', { method: 'POST', body: input });
  }
}
