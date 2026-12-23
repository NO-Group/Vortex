import type { Knex } from 'knex';
import { ApiError } from '../errors.js';

export interface VectorCollection {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  dimensions: number;
  created_at: Date | string;
}

export interface VectorItem {
  id: string;
  collection_id: string;
  item_id: string;
  vector: number[];
  payload: Record<string, unknown> | null;
  created_at: Date | string;
}

export interface VectorSearchResult {
  item_id: string;
  score: number;
  payload: Record<string, unknown> | null;
}

export interface VectorService {
  createCollection(
    userId: string,
    input: { name: string; description?: string; dimensions: number },
  ): Promise<VectorCollection>;
  listCollections(userId: string): Promise<VectorCollection[]>;
  deleteCollection(userId: string, collectionId: string): Promise<boolean>;

  insert(
    userId: string,
    collectionId: string,
    input: { itemId: string; vector: number[]; payload?: Record<string, unknown> },
  ): Promise<VectorItem>;
  upsert(
    userId: string,
    collectionId: string,
    input: { itemId: string; vector: number[]; payload?: Record<string, unknown> },
  ): Promise<VectorItem>;
  delete(userId: string, collectionId: string, itemId: string): Promise<boolean>;
  list(userId: string, collectionId: string, limit?: number): Promise<VectorItem[]>;

  search(
    userId: string,
    collectionId: string,
    queryVector: number[],
    opts?: { limit?: number; filter?: Record<string, unknown> },
  ): Promise<VectorSearchResult[]>;
}

/** Cosine similarity: (a · b) / (|a| × |b|). Returns -1 to 1. */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function assertCollectionOwnership(db: Knex, userId: string, collectionId: string): Promise<{ dimensions: number }> {
  const col = await db('vortex_vector_collections').where({ id: collectionId }).first();
  if (!col) throw ApiError.notFound('Collection not found');
  if (col.user_id !== userId) {
    throw ApiError.forbidden('You do not own this collection');
  }
  return col;
}

function validateVector(vector: number[], expectedDim: number): void {
  if (vector.length !== expectedDim) throw ApiError.badRequest(`Vector dimension ${vector.length} != collection dimension ${expectedDim}`);
  if (vector.length > 4096) throw ApiError.badRequest('Vector too large');
  for (const v of vector) {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw ApiError.badRequest('Vector must contain only finite numbers');
  }
}

function sanitizePayload(payload?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!payload) return null;
  const s = JSON.stringify(payload);
  if (s.length > 8192) throw ApiError.badRequest('Payload too large (max 8k)');
  return payload;
}

export function createVectorService(db: Knex): VectorService {
  return {
    async createCollection(userId, input) {
      const [row] = await db('vortex_vector_collections').insert({
        user_id: userId,
        name: input.name,
        description: input.description ?? null,
        dimensions: input.dimensions,
      }).returning('*');
      return row;
    },

    async listCollections(userId) {
      return db('vortex_vector_collections')
        .select('*')
        .where('user_id', userId)
        .orderBy('created_at', 'desc');
    },

    async deleteCollection(userId, collectionId) {
      const result = await db('vortex_vector_collections')
        .where({ id: collectionId, user_id: userId })
        .delete();
      if (result > 0) {
        await db('vortex_vector_items').where({ collection_id: collectionId }).delete();
      }
      return result > 0;
    },

    async insert(userId, collectionId, input) {
      const col = await assertCollectionOwnership(db, userId, collectionId);
      validateVector(input.vector, col.dimensions);
      const payload = sanitizePayload(input.payload ?? null);
      const [row] = await db('vortex_vector_items').insert({
        collection_id: collectionId,
        item_id: input.itemId,
        vector: input.vector,
        payload,
      }).returning('*');
      return row;
    },

    async upsert(userId, collectionId, input) {
      const col = await assertCollectionOwnership(db, userId, collectionId);
      validateVector(input.vector, col.dimensions);
      const payload = sanitizePayload(input.payload ?? null);
      await db('vortex_vector_items')
        .where({ collection_id: collectionId, item_id: input.itemId })
        .delete();
      // bypass second check to avoid double query - insert raw
      const [row] = await db('vortex_vector_items').insert({
        collection_id: collectionId,
        item_id: input.itemId,
        vector: input.vector,
        payload,
      }).returning('*');
      return row;
    },

    async delete(userId, collectionId, itemId) {
      await assertCollectionOwnership(db, userId, collectionId);
      const result = await db('vortex_vector_items')
        .where({ collection_id: collectionId, item_id: itemId })
        .delete();
      return result > 0;
    },

    async list(userId, collectionId, limit = 100) {
      await assertCollectionOwnership(db, userId, collectionId);
      return db('vortex_vector_items')
        .select('*')
        .where({ collection_id: collectionId })
        .orderBy('created_at', 'desc')
        .limit(limit);
    },

    async search(userId, collectionId, queryVector, opts = {}) {
      const col = await assertCollectionOwnership(db, userId, collectionId);
      validateVector(queryVector, col.dimensions);
      const limit = Math.min(opts.limit ?? 10, 100);
      // filter injection guard: only flat primitive equality
      if (opts.filter) {
        const f = opts.filter as Record<string, unknown>;
        for (const [k, v] of Object.entries(f)) {
          if (k.length > 64) throw ApiError.badRequest('Filter key too long');
          if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') throw ApiError.badRequest('Filter values must be primitives');
        }
      }
      const items = await db('vortex_vector_items')
        .select('item_id', 'vector', 'payload')
        .where({ collection_id: collectionId })
        .limit(5000); // cap for in-process computation

      const scored = items.map((item) => ({
        item_id: item.item_id,
        score: cosineSimilarity(queryVector, item.vector as number[]),
        payload: item.payload as Record<string, unknown> | null,
      }));

      // Apply payload filter
      const filtered = opts.filter
        ? scored.filter((s) => {
            if (!s.payload) return false;
            return Object.entries(opts.filter!).every(([k, v]) => s.payload?.[k] === v);
          })
        : scored;

      // Sort by score descending and limit
      return filtered
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    },
  };
}
