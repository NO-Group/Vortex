import type { Knex } from 'knex';

/**
 * BYOK OAuth — user-owned provider credentials, encrypted at rest.
 * Replaces the deleted global vortex_oauth_providers (20261223000001) with a
 * per-owner model where each user supplies their own client_id/secret.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('vortex_byok_oauth_providers', (t) => {
    t.uuid('id').primary().defaultTo(knex.fn.uuid());
    t.uuid('owner_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('name', 32).notNullable(); // google, github, ... oidc, custom
    t.string('display_name', 64).notNullable();
    t.string('client_id', 512).notNullable();
    t.text('client_secret_encrypted').notNullable(); // AES-256-GCM JSON
    t.string('auth_url', 512).notNullable();
    t.string('token_url', 512).notNullable();
    t.string('userinfo_url', 512).notNullable();
    t.string('scopes', 256).notNullable().defaultTo('openid profile email');
    t.jsonb('extra').nullable();
    t.boolean('enabled').notNullable().defaultTo(true);
    t.text('discovery_url').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['owner_id', 'name']);
    t.index(['name']);
    t.index(['owner_id']);
  });

  await knex.schema.createTable('vortex_byok_oauth_accounts', (t) => {
    t.uuid('id').primary().defaultTo(knex.fn.uuid());
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.uuid('owner_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('provider', 32).notNullable();
    t.string('provider_user_id', 256).notNullable();
    t.string('provider_email', 256).nullable();
    t.jsonb('profile').nullable();
    t.timestamp('linked_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['provider', 'provider_user_id', 'owner_id']);
    t.index(['user_id']);
    t.index(['owner_id']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('vortex_byok_oauth_accounts');
  await knex.schema.dropTableIfExists('vortex_byok_oauth_providers');
}
