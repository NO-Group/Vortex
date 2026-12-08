import type { Knex } from 'knex';

/**
 * Persist function cold-start metrics + lifecycle enforcement stamp.
 * Previous in-memory ring (5k) now has a DB backing for p50/p99 history.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('function_metrics', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('function_name').notNullable();
    t.integer('duration_ms').notNullable();
    t.boolean('cold_start').notNullable().defaultTo(false);
    t.boolean('error').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['function_name']);
    t.index(['created_at']);
  });

  await knex.schema.createTable('lifecycle_runs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('policy_id').notNullable();
    t.text('resource').notNullable();
    t.text('action').notNullable();
    t.integer('matched').notNullable().defaultTo(0);
    t.integer('affected').notNullable().defaultTo(0);
    t.jsonb('details').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['policy_id']);
    t.index(['resource']);
  });

  // encryption key rotation journal (auditable)
  await knex.schema.createTable('encryption_key_rotations', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('from_version').notNullable();
    t.text('to_version').notNullable();
    t.text('actor_id').nullable();
    t.boolean('reencrypted').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('encryption_key_rotations');
  await knex.schema.dropTableIfExists('lifecycle_runs');
  await knex.schema.dropTableIfExists('function_metrics');
}
