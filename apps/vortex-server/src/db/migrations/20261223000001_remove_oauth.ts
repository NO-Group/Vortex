import type { Knex } from 'knex';

/**
 * Remove OAuth (social login) tables per owner request 2026-12-23 — 2/13.
 * Previously: vortex_oauth_providers + vortex_oauth_accounts (v0.8).
 * OIDC provider (vortex_oauth_clients etc.) is intentionally kept — Vortex as IdP is separate.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('vortex_oauth_accounts');
  await knex.schema.dropTableIfExists('vortex_oauth_providers');
}

export async function down(knex: Knex): Promise<void> {
  // Recreate tables for rollback — matches 20261024000002_oauth original schema
  await knex.schema.createTable('vortex_oauth_providers', (t) => {
    t.uuid('id').primary().defaultTo(knex.fn.uuid());
    t.string('name', 32).notNullable().unique();
    t.string('display_name', 64).notNullable();
    t.string('client_id', 256).notNullable();
    t.text('client_secret').notNullable();
    t.string('auth_url', 512).notNullable();
    t.string('token_url', 512).notNullable();
    t.string('userinfo_url', 512).notNullable();
    t.string('scopes', 256).notNullable().defaultTo('openid profile email');
    t.jsonb('extra').nullable();
    t.boolean('enabled').notNullable().defaultTo(true);
    t.text('discovery_url').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.schema.createTable('vortex_oauth_accounts', (t) => {
    t.uuid('id').primary().defaultTo(knex.fn.uuid());
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('provider', 32).notNullable();
    t.string('provider_user_id', 256).notNullable();
    t.string('provider_email', 256).nullable();
    t.jsonb('profile').nullable();
    t.timestamp('linked_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['provider', 'provider_user_id']);
    t.index(['user_id']);
  });
}
