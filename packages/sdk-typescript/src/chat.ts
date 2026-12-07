/**
 * Vortex E2E Chat — client-only encryption via libsodium.
 *
 * HARD RULES:
 * - All crypto is libsodium high-level APIs with default settings. No custom ciphers.
 * - Private keys NEVER leave device, NEVER go to server. Stored only via SecureStorage (Keychain/Keystore abstraction).
 * - Server is opaque-blob relay only. It stores only senderId, recipientId, timestamp + ciphertext.
 *
 * Usage:
 *   const chat = new Chat(vortex.http);
 *   await chat.init(); // generates identity keypair if missing
 *   await chat.sendMessage(recipientUserId, "hello");
 *   chat.onMessage((msg) => console.log(msg.text, msg.senderId));
 *   // Safety verification:
 *   console.log(await chat.getFingerprint(userId));
 */

import _sodium from 'libsodium-wrappers';

// Types for libsodium dynamic import
type Sodium = typeof _sodium;

export interface SecureStorage {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
  removeItem(key: string): Promise<void> | void;
}

/**
 * Default browser storage — uses localStorage. For production mobile,
 * pass Keychain/Keystore-backed storage (e.g. expo-secure-store, react-native-keychain).
 * WARNING: localStorage is NOT secure storage; it is the fallback for web demos.
 * Pass a real SecureStorage in production.
 */
class FallbackStorage implements SecureStorage {
  async getItem(key: string): Promise<string | null> {
    try {
      if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
    } catch {}
    // Node fallback: in-memory
    return (globalThis as any).__vortex_mem?.[key] ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') { localStorage.setItem(key, value); return; }
    } catch {}
    const m = (globalThis as any).__vortex_mem ?? ((globalThis as any).__vortex_mem = {});
    m[key] = value;
  }
  async removeItem(key: string): Promise<void> {
    try {
      if (typeof localStorage !== 'undefined') { localStorage.removeItem(key); return; }
    } catch {}
    const m = (globalThis as any).__vortex_mem;
    if (m) delete m[key];
  }
}

function toBase64(u8: Uint8Array, sodium: Sodium): string {
  return sodium.to_base64(u8, _sodium.base64_variants.ORIGINAL);
}
function fromBase64(b64: string, sodium: Sodium): Uint8Array {
  return sodium.from_base64(b64, _sodium.base64_variants.ORIGINAL);
}

export interface DecryptedMessage {
  id: string;
  senderId: string;
  text: string;
  timestamp: string;
}

export class Chat {
  private sodium!: Sodium;
  private ready = false;
  private storage: SecureStorage;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private listeners: Array<(msg: DecryptedMessage) => void> = [];

  // Cache of identity private keys in memory after load
  private myPrivateKey: Uint8Array | null = null;
  private myPublicKey: Uint8Array | null = null;
  private myFingerprint: string | null = null;

  constructor(
    private readonly http: { request<T>(path: string, opts?: any): Promise<T>; baseUrl: string; getToken(): string | null },
    opts: { storage?: SecureStorage } = {},
  ) {
    this.storage = opts.storage ?? new FallbackStorage();
  }

  /** Initialize libsodium and load or generate identity keypair (client-side). */
  async init(): Promise<{ publicKey: string; fingerprint: string }> {
    await _sodium.ready;
    this.sodium = _sodium;
    this.ready = true;

    const storedPriv = await this.storage.getItem('vortex:e2e:privkey');
    const storedPub = await this.storage.getItem('vortex:e2e:pubkey');
    const storedFp = await this.storage.getItem('vortex:e2e:fingerprint');

    if (storedPriv && storedPub) {
      this.myPrivateKey = fromBase64(storedPriv, this.sodium);
      this.myPublicKey = fromBase64(storedPub, this.sodium);
      this.myFingerprint = storedFp;
      return { publicKey: storedPub, fingerprint: storedFp! };
    }

    // Generate new X25519 keypair via libsodium high-level API
    const kp = this.sodium.crypto_box_keypair();
    const pubB64 = toBase64(kp.publicKey, this.sodium);
    const privB64 = toBase64(kp.privateKey, this.sodium);
    const fp = this.computeFingerprint(kp.publicKey);

    await this.storage.setItem('vortex:e2e:privkey', privB64);
    await this.storage.setItem('vortex:e2e:pubkey', pubB64);
    await this.storage.setItem('vortex:e2e:fingerprint', fp);

    this.myPrivateKey = kp.privateKey;
    this.myPublicKey = kp.publicKey;
    this.myFingerprint = fp;

    // Also generate and cache 10 one-time prekeys (public only goes to server)
    await this.ensurePrekeys(10);

    return { publicKey: pubB64, fingerprint: fp };
  }

  private computeFingerprint(pubkey: Uint8Array): string {
    const hash = this.sodium.crypto_generichash(16, pubkey, null); // 128-bit fingerprint via BLAKE2b, libsodium default
    const hex = Array.from(hash).map(b => b.toString(16).padStart(2, '0')).join('');
    // Safety number: groups of 4
    return hex.match(/.{1,4}/g)!.join(' ');
  }

  /** Public fingerprint for self or for verifying a peer's identity key. */
  async getFingerprint(userId?: string): Promise<string> {
    if (!this.ready) await this.init();
    if (!userId) return this.myFingerprint!;
    // Fetch peer's identity key from server
    const bundle = await this.http.request<{ identityKey: { public_key: string; fingerprint: string } }>(
      `/v1/chat/keys/${userId}`, { method: 'GET' }
    );
    // Return server-stored fingerprint; caller should compare out-of-band and also compute locally
    return bundle.identityKey.fingerprint;
  }

  /** Verify safety number out-of-band: compare fingerprints. */
  async verifyFingerprint(userId: string, expectedFingerprint: string): Promise<boolean> {
    const actual = await this.getFingerprint(userId);
    return actual.replace(/\s/g, '') === expectedFingerprint.replace(/\s/g, '');
  }

  private async ensurePrekeys(n = 20): Promise<string[]> {
    const prekeys: string[] = [];
    const privMap: Record<string, string> = {};

    // Check existing local prekeys count
    const existingRaw = await this.storage.getItem('vortex:e2e:prekeys');
    let existing: Array<{ id: string; pub: string; priv: string }> = [];
    if (existingRaw) {
      try { existing = JSON.parse(existingRaw); } catch {}
    }
    if (existing.length >= n) return existing.map(e => e.pub);

    const toGen = n - existing.length;
    for (let i = 0; i < toGen; i++) {
      const kp = this.sodium.crypto_box_keypair();
      const pubB64 = toBase64(kp.publicKey, this.sodium);
      const privB64 = toBase64(kp.privateKey, this.sodium);
      existing.push({ id: `local-${Date.now()}-${i}`, pub: pubB64, priv: privB64 });
      prekeys.push(pubB64);
    }
    await this.storage.setItem('vortex:e2e:prekeys', JSON.stringify(existing));
    return existing.map(e => e.pub);
  }

  /** Publish identity key + prekeys to server (public only). */
  async publishKeys(): Promise<void> {
    if (!this.ready) await this.init();
    const pubkey = await this.storage.getItem('vortex:e2e:pubkey');
    const fp = await this.storage.getItem('vortex:e2e:fingerprint');
    const prekeysRaw = await this.storage.getItem('vortex:e2e:prekeys');
    const prekeys = prekeysRaw ? (JSON.parse(prekeysRaw) as Array<{ pub: string }>).map(p => p.pub) : await this.ensurePrekeys(10);

    await this.http.request('/v1/chat/keys', {
      method: 'POST',
      body: {
        identityKey: { publicKey: pubkey, fingerprint: fp },
        prekeys,
      },
    });
  }

  /**
   * Encrypt and send a message (client-side only crypto).
   * Uses libsodium crypto_box_easy with ephemeral keypair + recipient pubkey (prekey or identity).
   */
  async sendMessage(recipientUserId: string, text: string): Promise<{ id: string }> {
    if (!this.ready) await this.init();
    if (!text || text.length > 10_000) throw new Error('Message must be 1..10000 chars');

    // 1. Fetch recipient bundle (identity + one-time prekey)
    const bundle = await this.http.request<{
      identityKey: { public_key: string; fingerprint: string };
      prekey: { public_key: string } | null;
    }>(`/v1/chat/keys/${recipientUserId}`, { method: 'GET' });

    const recipientPubB64 = bundle.prekey?.public_key ?? bundle.identityKey.public_key;
    const recipientPub = fromBase64(recipientPubB64, this.sodium);

    // 2. Generate ephemeral keypair (high-level API, default)
    const eph = this.sodium.crypto_box_keypair();
    const nonce = this.sodium.randombytes_buf(this.sodium.crypto_box_NONCEBYTES);

    // 3. Encrypt via libsodium high-level crypto_box_easy (XSalsa20+Poly1305 via X25519)
    const msgU8 = this.sodium.from_string(text);
    const ciphertextU8 = this.sodium.crypto_box_easy(msgU8, nonce, recipientPub, eph.privateKey);

    const res = await this.http.request<{ id: string }>('/v1/chat/messages', {
      method: 'POST',
      body: {
        recipientId: recipientUserId,
        ciphertext: toBase64(ciphertextU8, this.sodium),
        nonce: toBase64(nonce, this.sodium),
        ephemeralPubkey: toBase64(eph.publicKey, this.sodium),
      },
    });
    return res;
  }

  /** Poll and decrypt pending messages. Calls callback per message. */
  async pollOnce(): Promise<DecryptedMessage[]> {
    if (!this.ready) await this.init();
    const priv = this.myPrivateKey ?? fromBase64((await this.storage.getItem('vortex:e2e:privkey'))!, this.sodium);
    const prekeysRaw = await this.storage.getItem('vortex:e2e:prekeys');
    const prekeys: Array<{ pub: string; priv: string }> = prekeysRaw ? JSON.parse(prekeysRaw) : [];

    // Build list of candidate private keys (identity + prekeys) for trial decryption
    const candidates: Uint8Array[] = [priv, ...prekeys.map(p => fromBase64(p.priv, this.sodium))];

    const data = await this.http.request<{ messages: Array<{ id: string; sender_id: string; ciphertext: string; nonce: string; ephemeral_pubkey: string; created_at: string }> }>(
      '/v1/chat/messages', { method: 'GET' }
    );

    const decrypted: DecryptedMessage[] = [];
    for (const m of data.messages) {
      try {
        const ct = fromBase64(m.ciphertext, this.sodium);
        const nonce = fromBase64(m.nonce, this.sodium);
        const ephPub = fromBase64(m.ephemeral_pubkey, this.sodium);
        let plaintext: Uint8Array | null = null;

        // Try each private key; tampered ciphertext will fail all and be skipped
        for (const cand of candidates) {
          try {
            plaintext = this.sodium.crypto_box_open_easy(ct, nonce, ephPub, cand);
            if (plaintext) break;
          } catch {}
        }
        if (!plaintext) {
          // Tampered or wrong key — reject silently (don't ack; let caller handle)
          continue;
        }
        const text = this.sodium.to_string(plaintext);
        decrypted.push({ id: m.id, senderId: m.sender_id, text, timestamp: m.created_at });
        // Notify listeners
        for (const cb of this.listeners) cb({ id: m.id, senderId: m.sender_id, text, timestamp: m.created_at });
      } catch {
        // Never throw for one bad message
        continue;
      }
    }
    return decrypted;
  }

  /**
   * Decrypt a single message ciphertext (for tamper test). Throws if tampered.
   */
  async decryptRaw(ciphertextB64: string, nonceB64: string, ephemeralPubkeyB64: string): Promise<string> {
    if (!this.ready) await this.init();
    const priv = this.myPrivateKey!;
    const ct = fromBase64(ciphertextB64, this.sodium);
    const nonce = fromBase64(nonceB64, this.sodium);
    const ephPub = fromBase64(ephemeralPubkeyB64, this.sodium);
    const pt = this.sodium.crypto_box_open_easy(ct, nonce, ephPub, priv);
    return this.sodium.to_string(pt);
  }

  /** Acknowledge (delete) a message after processing. */
  async ackMessage(messageId: string): Promise<void> {
    await this.http.request(`/v1/chat/messages/${messageId}/ack`, { method: 'POST' });
  }

  /** Subscribe to incoming messages via polling. Returns unsubscribe. */
  onMessage(callback: (msg: DecryptedMessage) => void, pollIntervalMs = 5000): () => void {
    this.listeners.push(callback);
    if (!this.pollTimer) {
      this.pollTimer = setInterval(() => { void this.pollOnce().catch(() => {}); }, pollIntervalMs);
      // Immediate poll
      void this.pollOnce().catch(() => {});
    }
    return () => {
      this.listeners = this.listeners.filter(c => c !== callback);
      if (this.listeners.length === 0 && this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    };
  }

  /** Stop polling. */
  disconnect(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    this.listeners = [];
  }
}
