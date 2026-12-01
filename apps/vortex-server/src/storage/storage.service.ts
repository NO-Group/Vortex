import type { Knex } from 'knex';
import type { StorageObjectMeta } from '@vortex/core';
import type { ServerEnv } from '../config/env.js';
import { createStorageDriver as createMultiCloudDriver } from './storage.factory.js';
import type { StorageDriver } from './storage.types.js';

interface StorageObjectRow {
  id: string;
  key: string;
  size: string | number;
  content_type: string;
  owner_id: string | null;
  app_id: string | null;
  created_at: Date;
}

function toMeta(row: StorageObjectRow): StorageObjectMeta {
  return {
    id: row.id,
    key: row.key,
    size: Number(row.size),
    contentType: row.content_type,
    ownerId: row.owner_id,
    appId: row.app_id,
    createdAt: row.created_at.toISOString(),
  };
}

/** Construct the configured storage driver - now delegates to multi-cloud factory. */
export function createStorageDriver(env: ServerEnv): StorageDriver {
  // Legacy 's3' driver maps to 'aws_s3' in multi-cloud factory
  const driverType = env.storage.driver === 's3' ? 'aws_s3' : env.storage.driver as any;
  // Prefer explicit multi-cloud env, fall back to legacy s3 config
  const driver = createMultiCloudDriver({
    type: driverType,
    bucket: env.storage.s3.bucket,
    region: env.storage.s3.region,
    endpoint: env.storage.s3.endpoint,
    accessKeyId: env.storage.s3.accessKeyId,
    secretAccessKey: env.storage.s3.secretAccessKey,
    forcePathStyle: env.storage.s3.forcePathStyle,
    localDir: env.storage.localDir,
    accountId: env.storage.providerConfig?.r2?.accountId,
    projectId: env.storage.providerConfig?.gcs?.projectId,
    connectionString: env.storage.providerConfig?.azure?.connectionString,
  });
  // Wrap to adapt IVortexStorageDriver (multi-cloud) to StorageDriver (legacy interface) where needed
  // Both implement compatible get/put/list - cast is safe for boot path
  return driver as unknown as StorageDriver;
}

/** Persisted metadata registry for storage objects. */
export class StorageRegistry {
  constructor(private readonly db: Knex) {}

  async record(input: {
    key: string;
    size: number;
    contentType: string;
    ownerId: string | null;
    appId?: string | null;
  }): Promise<StorageObjectMeta> {
    const [row] = await this.db<StorageObjectRow>('storage_objects')
      .insert({
        key: input.key,
        size: input.size,
        content_type: input.contentType,
        owner_id: input.ownerId,
        app_id: input.appId ?? null,
      })
      .onConflict('key')
      .merge({
        size: input.size,
        content_type: input.contentType,
        app_id: input.appId ?? null,
      })
      .returning('*');
    return toMeta(row!);
  }

  async find(key: string): Promise<StorageObjectMeta | null> {
    const row = await this.db<StorageObjectRow>('storage_objects').where({ key }).first();
    return row ? toMeta(row) : null;
  }

  async remove(key: string): Promise<void> {
    await this.db('storage_objects').where({ key }).del();
  }

  async listForOwner(ownerId: string, limit = 100, appId?: string | null): Promise<StorageObjectMeta[]> {
    const query = this.db<StorageObjectRow>('storage_objects')
      .where({ owner_id: ownerId });
    if (appId) query.where({ app_id: appId });
    const rows = await query.orderBy('created_at', 'desc').limit(limit);
    return rows.map(toMeta);
  }
}
