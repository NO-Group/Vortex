import type { Knex } from 'knex';

/**
 * Publishable keys (vortex_pk_) = Supabase anon-equivalent for Vortex.
 * Lets frontends use Vortex without forcing user login — maps to `anon` role.
 * Also adds vortex_sk_ = secret/service key for completeness.
 * This migration:
 *  1) adds `key_type` to vortex_api_keys for clarity (publishable|secret|live)
 *  2) seeds `anon` role permissions (read-only, public-safe defaults)
 *  3) seeds `service` role as full-access alias (for vortex_sk_)
 */
export async function up(knex: Knex): Promise<void> {
  const hasKeyType = await knex.schema.hasColumn('vortex_api_keys', 'key_type');
  if (!hasKeyType) {
    await knex.schema.alterTable('vortex_api_keys', (t) => {
      t.string('key_type', 20).notNullable().defaultTo('live');
    });
  }

  // Seed anon role — safe public reads. Users can tighten via dashboard/policies.
  await knex('table_permissions').insert([
    {
      role: 'anon',
      table_name: 'notes',
      can_select: true,
      can_insert: false,
      can_update: false,
      can_delete: false,
      owner_column: null,
    },
    {
      role: 'anon',
      table_name: 'storage_objects',
      can_select: true,
      can_insert: false,
      can_update: false,
      can_delete: false,
      owner_column: null,
    },
  ]).onConflict(['role', 'table_name']).ignore();

  // Seed service role — server-to-server full access (mirrors admin but via API key)
  await knex('table_permissions').insert({
    role: 'service',
    table_name: '*',
    can_select: true,
    can_insert: true,
    can_update: true,
    can_delete: true,
    owner_column: null,
  }).onConflict(['role', 'table_name']).ignore();
}

export async function down(knex: Knex): Promise<void> {
  await knex('table_permissions').where({ role: 'anon' }).del();
  await knex('table_permissions').where({ role: 'service' }).del();
  const hasKeyType = await knex.schema.hasColumn('vortex_api_keys', 'key_type');
  if (hasKeyType) {
    await knex.schema.alterTable('vortex_api_keys', (t) => {
      t.dropColumn('key_type');
    });
  }
}
