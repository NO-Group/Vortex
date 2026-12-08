import type { Knex } from 'knex';
import { ApiError } from '../errors.js';

/**
 * E2E Chat Service — pure relay, zero crypto.
 * Server never sees private keys or plaintext; it only stores
 * opaque ciphertext blobs and public key material supplied by clients.
 *
 * Encryption/decryption is CLIENT-ONLY via libsodium (see SDK).
 */

export interface IdentityKeyRow {
  user_id: string;
  public_key: string;
  fingerprint: string;
  created_at: string;
  updated_at: string;
}

export interface PrekeyRow {
  id: string;
  user_id: string;
  public_key: string;
  used: boolean;
  created_at: string;
}

export interface MessageRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  ciphertext: string;
  nonce: string | null;
  ephemeral_pubkey: string | null;
  created_at: string;
  expires_at: string;
}

export class ChatService {
  constructor(private readonly db: Knex) {}

  // ── Identity + Prekeys ───────────────────────────────────────────

  async publishKeys(
    userId: string,
    identityKey: { publicKey: string; fingerprint: string },
    prekeys: string[],
  ): Promise<void> {
    // Validate base64-ish length to avoid junk; don't log values
    if (!identityKey.publicKey || identityKey.publicKey.length < 20) {
      throw ApiError.badRequest('Invalid identity public key');
    }
    if (!Array.isArray(prekeys) || prekeys.length === 0 || prekeys.length > 200) {
      throw ApiError.badRequest('prekeys must be array of 1..200 public keys');
    }

    await this.db.transaction(async (trx) => {
      await trx('e2e_identity_keys')
        .insert({
          user_id: userId,
          public_key: identityKey.publicKey,
          fingerprint: identityKey.fingerprint,
          updated_at: trx.fn.now(),
        })
        .onConflict('user_id')
        .merge({
          public_key: identityKey.publicKey,
          fingerprint: identityKey.fingerprint,
          updated_at: trx.fn.now(),
        });

      // Insert prekeys batch (public only)
      const rows = prekeys.map((pk) => ({
        user_id: userId,
        public_key: pk,
      }));
      // Use batch insert; if duplicate public_key for same user, ignore? Allow duplicates as distinct prekeys
      await trx('e2e_prekeys').insert(rows);
    });
  }

  async getPrekeyBundle(userId: string): Promise<{ identityKey: IdentityKeyRow | null; prekey: PrekeyRow | null }> {
    const identityKey = await this.db<IdentityKeyRow>('e2e_identity_keys').where({ user_id: userId }).first();
    // Atomic claim: select one unused prekey and mark used in same transaction
    const prekey = await this.db.transaction(async (trx) => {
      const row = await trx<PrekeyRow>('e2e_prekeys').where({ user_id: userId, used: false }).orderBy('created_at', 'asc').first();
      if (!row) return null;
      await trx('e2e_prekeys').where({ id: row.id }).update({ used: true });
      return { ...row, used: true };
    });
    if (!identityKey) {
      throw ApiError.notFound('No identity key for user');
    }
    return { identityKey: identityKey ?? null, prekey };
  }

  // ── Messages (opaque) ────────────────────────────────────────────

  async sendMessage(
    senderId: string,
    recipientId: string,
    ciphertext: string,
    opts: { nonce?: string; ephemeralPubkey?: string } = {},
  ): Promise<MessageRow> {
    if (!ciphertext || typeof ciphertext !== 'string' || ciphertext.length < 16) {
      throw ApiError.badRequest('Invalid ciphertext');
    }
    if (ciphertext.length > 64 * 1024) {
      throw ApiError.badRequest('Ciphertext too large (max 64KB)');
    }
    // Verify recipient exists (without leaking whether existence check failed for privacy? But we 404)
    const recipient = await this.db('users').where({ id: recipientId }).first();
    if (!recipient) throw ApiError.notFound('Recipient not found');

    const [row] = await this.db<MessageRow>('e2e_messages')
      .insert({
        sender_id: senderId,
        recipient_id: recipientId,
        ciphertext,
        nonce: opts.nonce ?? null,
        ephemeral_pubkey: opts.ephemeralPubkey ?? null,
      })
      .returning('*');
    return row!;
  }

  async getPendingMessages(userId: string): Promise<MessageRow[]> {
    return this.db<MessageRow>('e2e_messages').where({ recipient_id: userId }).orderBy('created_at', 'asc').limit(200);
  }

  async ackMessage(userId: string, messageId: string): Promise<void> {
    const deleted = await this.db('e2e_messages').where({ id: messageId, recipient_id: userId }).del();
    if (deleted === 0) throw ApiError.notFound('Message not found or not owned by you');
  }

  async deleteExpired(): Promise<number> {
    const deleted = await this.db('e2e_messages').where('expires_at', '<', this.db.fn.now()).del();
    return deleted;
  }

  // Helpers for tests
  async countMessages(): Promise<number> {
    const r = await this.db('e2e_messages').count<{ count: string }>('id as count').first();
    return Number(r?.count ?? 0);
  }
}
