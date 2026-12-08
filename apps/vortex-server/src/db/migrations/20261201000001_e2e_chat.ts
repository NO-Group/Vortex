import type { Knex } from 'knex';

/**
 * E2E 1:1 text chat — opaque-blob relay.
 * Server NEVER sees plaintext or private keys.
 * Tables store only public keys / opaque ciphertext + sender/recipient/timestamp.
 */
export async function up(knex: Knex): Promise<void> {
  // One identity public key per user (ed25519/x25519 via libsodium on client)
  await knex.schema.createTable('e2e_identity_keys', (t) => {
    t.uuid('user_id').primary().references('id').inTable('users').onDelete('CASCADE');
    t.text('public_key').notNullable(); // base64 public key, client-generated
    t.text('fingerprint').notNullable(); // hex fingerprint for safety number
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  // One-time prekeys (public only). Client uploads batch; server hands out one and marks used.
  await knex.schema.createTable('e2e_prekeys', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.text('public_key').notNullable(); // base64
    t.boolean('used').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'used']);
  });

  // Opaque message blobs — NEVER plaintext. Only ciphertext + routing metadata.
  await knex.schema.createTable('e2e_messages', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('sender_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.uuid('recipient_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.text('ciphertext').notNullable(); // base64 opaque blob from client
    t.text('nonce').nullable(); // optional nonce if client uses crypto_box; stored opaque
    t.text('ephemeral_pubkey').nullable(); // ephemeral pubkey for crypto_box
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('expires_at', { useTz: true }).notNullable().defaultTo(knex.raw(`now() + interval '30 days'`));
    t.index(['recipient_id', 'created_at']);
    t.index(['expires_at']);
    t.index(['sender_id']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('e2e_messages');
  await knex.schema.dropTableIfExists('e2e_prekeys');
  await knex.schema.dropTableIfExists('e2e_identity_keys');
}
