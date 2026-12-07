import type { Knex } from 'knex';
import crypto from 'node:crypto';

export interface ApiKey {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: string[] | null;
  last_used_at: Date | string | null;
  created_at: Date | string;
  revoked_at: Date | string | null;
  key_type?: string | null;
  app_id?: string | null;
}

export interface ApiKeyCreateResult {
  id: string;
  name: string;
  key: string;      // full key — shown once at creation
  key_prefix: string;
  scopes: string[] | null;
  created_at: Date | string;
  key_type?: string;
}

export type ApiKeyType = 'live' | 'publishable' | 'secret';

export interface ApiKeyService {
  create(
    userId: string,
    name: string,
    scopes?: string[],
    opts?: { keyType?: ApiKeyType; appId?: string },
  ): Promise<ApiKeyCreateResult>;
  list(userId: string): Promise<ApiKey[]>;
  revoke(userId: string, apiKeyId: string): Promise<boolean>;
  rotate(userId: string, apiKeyId: string): Promise<(ApiKeyCreateResult & { rotatedFrom: string }) | null>;
  validate(
    key: string,
  ): Promise<{ userId: string; scopes: string[] | null; keyType?: string; role: string } | null>;
  touch(keyHash: string): Promise<void>;
}

export function createApiKeyService(db: Knex): ApiKeyService {
  const HASH_ALGORITHM = 'sha256';
  const PREFIXES: Record<ApiKeyType, string> = {
    live: 'vortex_live_',
    publishable: 'vortex_pk_',
    secret: 'vortex_sk_',
  };
  const KEY_LENGTH = 48; // hex chars after prefix

  function generateKey(keyType: ApiKeyType = 'live'): string {
    const prefix = PREFIXES[keyType] ?? PREFIXES.live;
    return prefix + crypto.randomBytes(KEY_LENGTH / 2).toString('hex');
  }

  function hashKey(key: string): string {
    return crypto.createHash(HASH_ALGORITHM).update(key).digest('hex');
  }

  function detectType(key: string): ApiKeyType | null {
    if (key.startsWith(PREFIXES.publishable)) return 'publishable';
    if (key.startsWith(PREFIXES.secret)) return 'secret';
    if (key.startsWith(PREFIXES.live)) return 'live';
    return null;
  }

  function roleForType(keyType: ApiKeyType): string {
    if (keyType === 'publishable') return 'anon';
    if (keyType === 'secret') return 'service';
    return 'apikey';
  }

  return {
    async create(userId, name, scopes: string[] | null = null, opts = {}) {
      const keyType = opts.keyType ?? 'live';
      const key = generateKey(keyType);
      const keyHash = hashKey(key);
      const prefix = PREFIXES[keyType] ?? PREFIXES.live;
      const keyPrefix = key.slice(0, prefix.length + 8);

      const insertData: Record<string, unknown> = {
        user_id: userId,
        name,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        scopes: scopes ?? null,
        key_type: keyType,
      };
      // Only add app_id if column exists (post-migration)
      if (opts.appId) (insertData as any).app_id = opts.appId;

      const [row] = await db('vortex_api_keys').insert(insertData).returning(['id', 'name', 'key_prefix', 'scopes', 'created_at']);

      return {
        id: row.id,
        name: row.name,
        key,
        key_prefix: row.key_prefix,
        scopes: row.scopes,
        created_at: row.created_at,
        key_type: keyType,
      };
    },

    async list(userId) {
      return db('vortex_api_keys')
        .select('id', 'user_id', 'name', 'key_prefix', 'scopes', 'last_used_at', 'created_at', 'revoked_at', 'key_type', 'app_id')
        .where('user_id', userId)
        .whereNull('revoked_at')
        .orderBy('created_at', 'desc');
    },

    async revoke(userId, apiKeyId) {
      const result = await db('vortex_api_keys')
        .where('id', apiKeyId)
        .where('user_id', userId)
        .whereNull('revoked_at')
        .update({ revoked_at: db.fn.now() });
      return result > 0;
    },

    async rotate(userId, apiKeyId) {
      const old = await db('vortex_api_keys')
        .select('id', 'name', 'scopes', 'key_type', 'app_id')
        .where('id', apiKeyId).where('user_id', userId).whereNull('revoked_at').first();
      if (!old) return null;
      const keyType = (old.key_type as ApiKeyType) ?? detectType(old.key_prefix) ?? 'live';
      const prefix = PREFIXES[keyType] ?? PREFIXES.live;
      const key = generateKey(keyType);
      const keyHash = hashKey(key);
      const keyPrefix = key.slice(0, prefix.length + 8);
      const [row] = await db('vortex_api_keys').insert({
        user_id: userId,
        name: old.name,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        scopes: old.scopes ?? null,
        key_type: keyType,
        app_id: (old as any).app_id ?? null,
      } as any).returning(['id', 'name', 'key_prefix', 'scopes', 'created_at']);
      await db('vortex_api_keys').where('id', old.id).update({ revoked_at: db.fn.now() });
      return { id: row.id, name: row.name, key, key_prefix: row.key_prefix, scopes: row.scopes, created_at: row.created_at, key_type: keyType, rotatedFrom: old.id };
    },

    async validate(key) {
      const keyType = detectType(key);
      if (!keyType) return null;
      const keyHash = hashKey(key);

      const row = await db('vortex_api_keys')
        .select('user_id', 'scopes', 'key_type')
        .where('key_hash', keyHash)
        .whereNull('revoked_at')
        .first();

      if (!row) return null;
      const resolvedType = (row.key_type as ApiKeyType) ?? keyType;
      return { userId: row.user_id, scopes: row.scopes, keyType: resolvedType, role: roleForType(resolvedType) };
    },

    async touch(keyHash) {
      await db('vortex_api_keys')
        .where('key_hash', keyHash)
        .update({ last_used_at: db.fn.now() });
    },
  };
}

export const API_KEY_PREFIXES = {
  live: 'vortex_live_',
  publishable: 'vortex_pk_',
  secret: 'vortex_sk_',
} as const;
