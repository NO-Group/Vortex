import type { Knex } from 'knex';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Canonical migrations live next to the engine source (src/db/migrations).
// The old top-level ./migrations folder was removed — it contained stale
// copies that conflicted with the real schema.
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'src/db/migrations',
);

const config: Record<string, Knex.Config> = {
  development: {
    client: 'pg',
    connection: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/vortex',
    migrations: {
      directory: migrationsDir,
      tableName: 'vortex_migrations',
    },
  },
  production: {
    client: 'pg',
    connection: process.env.DATABASE_URL,
    migrations: {
      directory: migrationsDir,
      tableName: 'vortex_migrations',
    },
  },
};

export default config;
