import type { Knex } from 'knex';

/**
 * Branching — Supabase parity for preview environments + PITR.
 *
 * Supabase offers full DB clones per branch (CREATE DATABASE TEMPLATE).
 * That needs superuser and doubles storage. Vortex v1 does schema-per-branch:
 *   public               → production
 *   branch_<slug>        → isolated preview (CREATE SCHEMA + LIKE copy)
 *
 * Single Postgres, no superuser, works on Render free tier. Upgrade path to
 * physical DB clones later is documented — API stays identical.
 */
export async function up(knex: Knex): Promise<void> {
  const has = await knex.schema.hasTable('vortex_branches');
  if (has) return;

  await knex.schema.createTable('vortex_branches', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable().unique(); // slug: preview-123, staging
    t.text('schema_name').notNullable().unique(); // branch_preview_123
    t.uuid('source_branch_id').nullable().references('id').inTable('vortex_branches').onDelete('SET NULL');
    t.uuid('source_backup_id').nullable().references('id').inTable('backups').onDelete('SET NULL');
    t.text('status').notNullable().defaultTo('creating'); // creating | ready | failed | deleted
    t.text('created_by').nullable();
    t.text('error').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('ready_at', { useTz: true }).nullable();
    t.timestamp('expires_at', { useTz: true }).nullable();
    t.index(['status']);
    t.index(['created_by']);
  });

  // PITR timeline — records every backup + branch point for point-in-time graph
  const hasTimeline = await knex.schema.hasTable('vortex_pitr_log');
  if (!hasTimeline) {
    await knex.schema.createTable('vortex_pitr_log', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.text('action').notNullable(); // backup | branch | restore | prune
      t.text('ref_id').nullable(); // backup/branch id
      t.text('details').nullable();
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
      t.index(['action']);
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('vortex_pitr_log');
  await knex.schema.dropTableIfExists('vortex_branches');
}
