import { Client, type Notification } from 'pg';
import { randomUUID } from 'node:crypto';
import type { VortexEventBus, TableChangeAction } from './bus.js';

export interface CdcOptions {
  /** Postgres connection string (same as DATABASE_URL). */
  databaseUrl: string;
  /** Grace window to deduplicate app-layer emits vs DB NOTIFY for same row. */
  dedupeMs?: number;
}

interface CdcPayload {
  table: string;
  action: TableChangeAction;
  rows: Record<string, unknown>[];
  actorId?: string | null;
  timestamp?: string;
}

/**
 * PgCdcService — LISTEN vortex_cdc → bus.emitTableChange
 *
 * Supabase parity: catches writes that bypass the API (psql, SQL console,
 * background jobs, direct knex). The DB trigger vortex_cdc_notify() does
 * pg_notify('vortex_cdc', json) in the same transaction as the DML; this
 * service replays it onto the VortexEventBus so RealtimeHub fans it to WS
 * clients with no code change in the hub.
 *
 * Transport: one dedicated pg Client (not pool) that LISTENs forever with
 * reconnect backoff. 8000B notify limit is enforced DB-side (one row per
 * notify); large rows should use storage/large-payload path, not realtime.
 */
export class PgCdcService {
  private client: Client | null = null;
  private started = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  /** recent change fingerprint → expiry epoch ms, for app/db dedupe */
  private readonly seen = new Map<string, number>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  private readonly dedupeMs: number;

  constructor(
    private readonly bus: VortexEventBus,
    private readonly opts: CdcOptions,
  ) {
    this.dedupeMs = opts.dedupeMs ?? 2000;
  }

  /** Start LISTENing. Idempotent — call once at boot when CDC_ENABLED=true. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.sweepTimer = setInterval(() => this.sweep(), this.dedupeMs * 2 + 1000);
    // Allow Node to exit without waiting for this interval during tests
    if (this.sweepTimer && typeof (this.sweepTimer as unknown as { unref?: () => void }).unref === 'function') {
      (this.sweepTimer as unknown as { unref: () => void }).unref();
    }
    await this.connect();
  }

  async stop(): Promise<void> {
    this.started = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    const c = this.client;
    this.client = null;
    if (c) {
      try {
        await c.query('UNLISTEN vortex_cdc');
      } catch {}
      c.removeAllListeners();
      await c.end().catch(() => {});
    }
  }

  /** Mark a payload as already delivered (e.g. app-layer emit just happened). */
  markSeen(fingerprint: string): void {
    this.seen.set(fingerprint, Date.now() + this.dedupeMs);
  }

  /** Test helper — how many dedupe entries are live. */
  get seenCount(): number {
    return this.seen.size;
  }

  private fingerprint(payload: CdcPayload): string {
    // Stable key for deduping: table:action:rowIdsOrHash
    // Prefer `id` column if present, else full row JSON (truncated to 1k for map key)
    const ids = payload.rows
      .map((r) => (r as { id?: unknown }).id ?? JSON.stringify(r).slice(0, 200))
      .join(',');
    return `${payload.table}:${payload.action}:${ids}`;
  }

  private sweep(): void {
    const now = Date.now();
    for (const [k, exp] of this.seen) {
      if (exp <= now) this.seen.delete(k);
    }
  }

  // used by tests to avoid unused param lint
  private dedupeMsForTest(): number {
    return this.dedupeMs;
  }

  private async connect(): Promise<void> {
    if (!this.started) return;

    const client = new Client({ connectionString: this.opts.databaseUrl });
    client.on('error', (err: Error) => {
      console.warn('[cdc] pg client error:', (err as Error).message);
      this.scheduleReconnect();
    });
    client.on('end', () => {
      if (this.started) this.scheduleReconnect();
    });
    client.on('notification', (msg: Notification) => {
      if (msg.channel === 'vortex_cdc' && msg.payload) {
        this.handleNotify(msg.payload);
      }
    });

    try {
      await client.connect();
      await client.query('LISTEN vortex_cdc');
      this.client = client;
      this.reconnectAttempts = 0;
      console.log('[cdc] listening on vortex_cdc');
    } catch (err) {
      console.warn('[cdc] connect failed:', (err as Error).message);
      await client.end().catch(() => {});
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.started || this.reconnectTimer) return;
    const attempts = this.reconnectAttempts++;
    // Backoff: 0.5s, 1s, 2s, 5s, 5s...
    const delayMs = attempts === 0 ? 500 : attempts === 1 ? 1000 : attempts === 2 ? 2000 : 5000;
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      // Tear down stale client if still present
      const old = this.client;
      this.client = null;
      if (old) {
        old.removeAllListeners();
        await old.end().catch(() => {});
      }
      await this.connect();
    }, delayMs);
    if (typeof (this.reconnectTimer as unknown as { unref?: () => void }).unref === 'function') {
      (this.reconnectTimer as unknown as { unref: () => void }).unref();
    }
  }

  private handleNotify(raw: string): void {
    let payload: CdcPayload;
    try {
      payload = JSON.parse(raw) as CdcPayload;
    } catch {
      console.warn('[cdc] invalid JSON payload, skipping');
      return;
    }

    // Validate shape — ignore malformed notifies without crashing
    if (!payload.table || !payload.action || !Array.isArray(payload.rows)) {
      console.warn('[cdc] malformed payload, ignoring:', raw.slice(0, 200));
      return;
    }
    if (!['INSERT', 'UPDATE', 'DELETE'].includes(payload.action)) return;
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(payload.table)) return;

    const fp = this.fingerprint(payload);
    const existing = this.seen.get(fp);
    if (existing !== undefined && existing > Date.now()) {
      // Duplicate of an app-layer emit still in dedupe window — skip
      return;
    }
    this.seen.set(fp, Date.now() + this.dedupeMs);

    // Replay onto the bus so RealtimeHub → WebSockets + Redis bridge fan-out
    void import('../observability/metrics.service.js').then(({ metrics }) => metrics.cdcEvents.inc({ table: payload.table, action: payload.action })).catch(() => {});
    this.bus.emitTableChange({
      table: payload.table,
      action: payload.action as TableChangeAction,
      rows: payload.rows,
      // DB trigger propagates actor via current_setting('vortex.actor_id'), else null (direct psql)
      actorId: payload.actorId ?? null,
    });
  }

  /**
   * Pure helper for tests — parses and validates a raw notify without a live DB.
   * Returns the TableChange payload that would be emitted, or null if ignored.
   */
  static parseNotifyForTest(raw: string, _dedupeMs = 2000): { payload: CdcPayload; fingerprint: string } | null {
    let parsed: CdcPayload;
    try {
      parsed = JSON.parse(raw) as CdcPayload;
    } catch {
      return null;
    }
    if (!parsed.table || !parsed.action || !Array.isArray(parsed.rows)) return null;
    if (!['INSERT', 'UPDATE', 'DELETE'].includes(parsed.action)) return null;
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(parsed.table)) return null;
    const ids = parsed.rows
      .map((r) => (r as { id?: unknown }).id ?? JSON.stringify(r).slice(0, 200))
      .join(',');
    return { payload: parsed, fingerprint: `${parsed.table}:${parsed.action}:${ids}` };
  }
}
