import type { Knex } from 'knex';

/**
 * Sprint 2 — Backups hardening for Supabase parity (PITR prep).
 *
 * Before: backups table lacked error/checksum/verification fields and
 * service wrote `error` to a missing column. Supabase has daily PITR +
 * verified restores; we add the columns to make verification provable.
 */
export async function up(knex: Knex): Promise<void> {
  const hasTable = await knex.schema.hasTable('backups');
  if (!hasTable) return;

  const hasError = await knex.schema.hasColumn('backups', 'error');
  if (!hasError) {
    await knex.schema.alterTable('backups', (t) => {
      t.text('error').nullable();
    });
  }

  const hasChecksum = await knex.schema.hasColumn('backups', 'checksum');
  if (!hasChecksum) {
    await knex.schema.alterTable('backups', (t) => {
      t.text('checksum').nullable();
      t.text('checksum_algo').notNullable().defaultTo('sha256');
    });
  }

  const hasVerifiedAt = await knex.schema.hasColumn('backups', 'verified_at');
  if (!hasVerifiedAt) {
    await knex.schema.alterTable('backups', (t) => {
      t.timestamp('verified_at', { useTz: true }).nullable();
      t.text('verified_status').nullable(); // ok | failed | pending
      t.integer('table_count').nullable();
    });
  }

  const hasExpiresAt = await knex.schema.hasColumn('backups', 'expires_at');
  if (!hasExpiresAt) {
    await knex.schema.alterTable('backups', (t) => {
      t.timestamp('expires_at', { useTz: true }).nullable();
      t.integer('retention_days').notNullable().defaultTo(7);
    });
  }

  const hasFormat = await knex.schema.hasColumn('backups', 'format');
  if (!hasFormat) {
    await knex.schema.alterTable('backups', (t) => {
      t.text('format').notNullable().defaultTo('sql'); // sql | custom | tar
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  const hasTable = await knex.schema.hasTable('backups');
  if (!hasTable) return;
  // Keep columns on down for safety — data loss otherwise
}
