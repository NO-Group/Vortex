import type { HttpClient } from './http.js';
import { Jason as CoreJason } from '@vortex/jason';

/**
 * Vortex SDK Jason — client-side only encryption.
 * Server never sees password or raw key.
 */
export class Jason {
  constructor(private readonly http: HttpClient) {}

  /** Client-side seal to .jason bytes (password or raw 32B key) */
  async seal(data: unknown, opts: { password?: string; key?: Uint8Array }): Promise<Uint8Array> {
    return CoreJason.seal(data, opts);
  }
  async open(buf: Uint8Array, opts: { password?: string; key?: Uint8Array }): Promise<unknown> {
    return CoreJason.open(buf, opts);
  }

  /** Server-assisted seal via POST /v1/jason/seal */
  async sealViaServer(data: unknown, password?: string): Promise<Blob> {
    return this.http.request<Blob>('/v1/jason/seal', { method: 'POST', body: { data, password }, raw: true } as any);
  }
}
