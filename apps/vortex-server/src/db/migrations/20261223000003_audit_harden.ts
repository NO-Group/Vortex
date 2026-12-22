import type { Knex } from 'knex';

/**
 * Audit hardening 2026-12-23 (6/13): append-only hash chain + 90d retention index
 * Adds prev_hash/hash for tamper-evidence, no DELETE/UPDATE API (append-only).
 */
export async function up(knex: Knex): Promise<void> {
  const hasPrev = await knex.schema.hasColumn('vortex_audit_log', 'prev_hash');
  if (!hasPrev) {
    await knex.schema.alterTable('vortex_audit_log', (t) => {
      t.text('prev_hash').nullable();
      t.text('hash').nullable();
    });
  }
  // Retention: index on created_at for efficient 90d prune
  // created_at already indexed, ensure hash index for chain verification
  await knex.schema.raw(`CREATE INDEX IF NOT EXISTS vortex_audit_log_hash_idx ON vortex_audit_log (hash)`);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('vortex_audit_log', (t) => {
    t.dropColumn('prev_hash');
    t.dropColumn('hash');
  });
  await knex.schema.raw(`DROP INDEX IF EXISTS vortex_audit_log_hash_idx`);
}
