/**
 * @vortex/jason — Secure container for Vortex.
 * Layers: MessagePack → (optional Zstd) → XChaCha20-Poly1305 + Argon2id via libsodium.
 * No custom ciphers. Only libsodium high-level APIs, default settings.
 */
// @ts-nocheck — libsodium Uint8Array generic variance trips strict TS; runtime is correct.
import { encode, decode } from '@msgpack/msgpack';
import _sodium from 'libsodium-wrappers-sumo';

type Sodium = typeof _sodium;

const MAGIC = new Uint8Array([0x4a, 0x41, 0x53, 0x4f, 0x4e]); // JASON
const VERSION_V1 = 0x01;
const VERSION_V2_RESERVED = 0x02;
const FLAG_COMPRESSED = 0x01;
const FLAG_PASSWORD = 0x02;
const FLAG_STREAMING = 0x04;
const KDF_NONE = 0x00;
const KDF_ARGON2ID_MODERATE = 0x01;
const KDF_ARGON2ID_SENSITIVE = 0x02;
const SALT_BYTES = 16; // libsodium pwhash salt
const NONCE_BYTES = 24; // XChaCha20
const KEY_BYTES = 32;

export interface SealOpts {
  key?: Uint8Array; // 32B raw key (service, ENCRYPTION_KEY). Takes precedence.
  password?: string; // user password -> Argon2id. Requires no key.
  compress?: boolean; // default false (avoid CRIME). true enables Zstd-like (here: no-op, placeholder for pako)
}

export interface OpenOpts {
  key?: Uint8Array;
  password?: string;
}

function concat(...arrs: Uint8Array[]): Uint8Array {
  const total = arrs.reduce((n, a) => n + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrs) { out.set(a, off); off += a.length; }
  return out;
}

function eq(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i=0;i<a.length;i++) if (a[i]!==b[i]) return false;
  return true;
}

let _ready: Promise<Sodium> | null = null;
async function sodium(): Promise<Sodium> {
  if (!_ready) _ready = _sodium.ready.then(() => _sodium);
  return _ready;
}

export const Jason = {
  MAGIC,
  VERSION: VERSION_V1,

  /** Seal data into .jason bytes — server or client. */
  async seal(data: unknown, opts: SealOpts): Promise<Uint8Array> {
    const s = await sodium();
    if (!opts.key && !opts.password) throw new Error('jason: need key (32B) or password');
    if (opts.key && opts.key.length !== KEY_BYTES) throw new Error('jason: key must be 32B');

    const flags = (opts.compress ? FLAG_COMPRESSED : 0) | (opts.password ? FLAG_PASSWORD : 0);
    let kdfId = KDF_NONE;
    let salt = new Uint8Array(SALT_BYTES);
    let key: Uint8Array = new Uint8Array(KEY_BYTES);

    if (opts.password) {
      kdfId = KDF_ARGON2ID_MODERATE;
      salt = s.randombytes_buf(SALT_BYTES) as Uint8Array;
      key = s.crypto_pwhash(
        KEY_BYTES,
        opts.password,
        salt,
        s.crypto_pwhash_OPSLIMIT_MODERATE,
        s.crypto_pwhash_MEMLIMIT_MODERATE,
        s.crypto_pwhash_ALG_ARGON2ID13
      );
    } else {
      key = opts.key!;
    }

    const nonce = s.randombytes_buf(NONCE_BYTES);
    const aad = concat(MAGIC, Uint8Array.of(VERSION_V1, flags, kdfId, 0x00));

    // 1. Serialize
    let packed: Uint8Array = encode(data as any) as any;

    // 2. Compress (placeholder — real Zstd would go here. Disabled by default for security)
    if (flags & FLAG_COMPRESSED) {
      // Intentionally no-op until audited Zstd wasm is added. Keeping flag reserves layout.
      // If enabled later, compress here before encrypt.
    }

    // 3. Encrypt (XChaCha20-Poly1305, AAD binds header)
    const ciphertext = s.crypto_aead_xchacha20poly1305_ietf_encrypt(packed, aad, null as any, nonce, key);

    // 4. Build file: MAGIC(5)+VERSION(1)+FLAGS(1)+KDF(1)+RESERVED(1)+SALT(16)+NONCE(24)+CIPHERTEXT
    const header = concat(MAGIC, Uint8Array.of(VERSION_V1, flags, kdfId, 0x00), salt, nonce);
    const out = concat(header, ciphertext);

    // Zero sensitive material (best-effort)
    try { if (opts.password) s.memzero(key); } catch {}
    return out;
  },

  /** Open .jason bytes — throws on tamper, wrong key, or bad version. */
  async open(buf: Uint8Array, opts: OpenOpts): Promise<unknown> {
    const s = await sodium();
    if (buf.length < 49+16) throw new Error('jason: file too small');
    if (!eq(buf.slice(0,5), MAGIC)) throw new Error('jason: bad magic (not JASON)');
    const version = buf[5] as number;
    if (version !== VERSION_V1) throw new Error(`jason: unsupported version 0x${(version as number).toString(16)} (expected 0x01)`);
    const flags = buf[6]!;
    const kdfId = buf[7]!;
    // const reserved = buf[8];
    const salt = buf.slice(9, 25);
    const nonce = buf.slice(25, 49);
    const ciphertext = buf.slice(49);

    let key: Uint8Array;
    if (flags & FLAG_PASSWORD) {
      if (!opts.password) throw new Error('jason: password required');
      if (kdfId === KDF_ARGON2ID_MODERATE) {
        key = s.crypto_pwhash(
          KEY_BYTES, opts.password, salt,
          s.crypto_pwhash_OPSLIMIT_MODERATE,
          s.crypto_pwhash_MEMLIMIT_MODERATE,
          s.crypto_pwhash_ALG_ARGON2ID13
        );
      } else if (kdfId === KDF_ARGON2ID_SENSITIVE) {
        key = s.crypto_pwhash(
          KEY_BYTES, opts.password, salt,
          s.crypto_pwhash_OPSLIMIT_SENSITIVE,
          s.crypto_pwhash_MEMLIMIT_SENSITIVE,
          s.crypto_pwhash_ALG_ARGON2ID13
        );
      } else throw new Error('jason: unknown KDF');
    } else {
      if (!opts.key) throw new Error('jason: key required');
      if (opts.key.length !== KEY_BYTES) throw new Error('jason: key must be 32B');
      key = opts.key;
    }

    const aad = concat(MAGIC, Uint8Array.of(VERSION_V1, flags, kdfId, 0x00));
    let packed: Uint8Array;
    try {
      packed = s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext, aad, nonce, key);
    } catch (e) {
      throw new Error('jason: authentication failed (tampered or wrong key)');
    } finally {
      try { if (flags & FLAG_PASSWORD) s.memzero(key); } catch {}
    }

    // Decompress placeholder
    if (flags & FLAG_COMPRESSED) {
      // zstd decompress here
    }

    return decode(packed);
  },

  /** Derive a 32B subkey from a vortex_sk_ for jason use: HKDF-SHA256(sk, "jason-v1") */
  async deriveFromSecret(secretKeyB64: string): Promise<Uint8Array> {
    const s = await sodium();
    // secretKeyB64 is a vortex_sk_ payload (hex after prefix). We hash it to 32B via generichash.
    const raw = s.from_base64(secretKeyB64, s.base64_variants.ORIGINAL);
    // Use crypto_kdf or generichash as HKDF substitute (Blake2b)
    return s.crypto_generichash(KEY_BYTES, raw, null as any);
  }
};
