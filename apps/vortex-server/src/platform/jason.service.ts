import { randomBytes, createHash } from 'node:crypto';
import type { Knex } from 'knex';

/**
 * JasonService — platform interconnection for .jason.
 * Wraps Storage, Backups, DataExport, and EncryptionService so every
 * Vortex subsystem speaks JASON without duplicating crypto.
 *
 * Delegates actual crypto to @vortex/jason (libsodium). This file only
 * wires credentials and enforces platform policy (what's encrypted by default,
 * what key is used, what gets audited).
 */
export class JasonService {
  constructor(private readonly db: Knex, private readonly encryptionKeyB64?: string) {}

  /** 32B raw key for server-side raw-key mode. From ENCRYPTION_KEY (base64 or utf8). */
  private getServerKey(): Uint8Array | null {
    const raw = this.encryptionKeyB64 ?? process.env.ENCRYPTION_KEY;
    if (!raw) return null;
    // Accept base64(32B) or plain string (hashed to 32B for dev)
    try {
      const b64 = Buffer.from(raw, 'base64');
      if (b64.length === 32) return new Uint8Array(b64);
    } catch {}
    // Fallback: hash to 32B (dev-only, not for production)
    const h = createHash('sha256').update(raw).digest();
    return new Uint8Array(h);
  }

  /** Wrap bytes for Storage — called by storage-engine if x-vortex-jason header present */
  async wrapForStorage(plaintext: Uint8Array, opts: { password?: string } = {}): Promise<Uint8Array> {
    const { Jason } = await import('@vortex/jason');
    const key = this.getServerKey();
    if (key) {
      const out = await Jason.seal(plaintext, { key });
      // memzero is done inside Jason.seal for password path; for raw key we keep it
      return out;
    }
    if (opts.password) {
      return Jason.seal(plaintext, { password: opts.password });
    }
    throw new Error('jason: no server key (ENCRYPTION_KEY) and no password — cannot seal');
  }

  async unwrapForStorage(jasonBytes: Uint8Array, opts: { password?: string } = {}): Promise<Uint8Array> {
    const { Jason } = await import('@vortex/jason');
    const key = this.getServerKey();
    if (key) {
      const data = await Jason.open(jasonBytes, { key });
      // Storage stores raw bytes, not msgpack objects — we sealed Uint8Array, so decode gives Uint8Array
      return data as Uint8Array;
    }
    if (opts.password) return (await Jason.open(jasonBytes, { password: opts.password })) as Uint8Array;
    throw new Error('jason: no key to open');
  }

  /** Interconnect: BackupsService can call this to get encrypted dump stream */
  async sealBackup(payload: unknown): Promise<Uint8Array> {
    const { Jason } = await import('@vortex/jason');
    const key = this.getServerKey();
    if (!key) throw new Error('jason: ENCRYPTION_KEY required for backups');
    return Jason.seal(payload, { key });
  }

  /** Interconnect: DataExport can offer ?format=jason */
  async sealExport(rows: unknown[], password: string): Promise<Uint8Array> {
    const { Jason } = await import('@vortex/jason');
    return Jason.seal(rows, { password });
  }
}
