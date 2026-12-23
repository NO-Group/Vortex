import type { Knex } from 'knex';

/**
 * Notifications hardening 2026-12-23 (5/13): encrypt device tokens at rest (AES-GCM)
 * Token column was varchar(512) — encrypted payload needs TEXT.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('vortex_devices', (t) => {
    t.text('token').alter();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('vortex_devices', (t) => {
    t.string('token', 512).alter();
  });
}
