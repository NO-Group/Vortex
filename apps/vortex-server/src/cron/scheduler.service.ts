import type { AppContext } from '../context.js';
import { CronService } from './cron.service.js';
import { FunctionsService } from '../functions/functions.service.js';
import { QueryService } from '../db/query.service.js';
import { RbacService } from '../db/rbac.js';
import {
  executeFunction,
  FunctionTimeoutError,
  FunctionCompileError,
  type FnSandboxGlobals,
} from '../functions/runtime.js';
import type { FunctionRequest } from '../functions/functions.types.js';
import type { CronJobRow } from './cron.service.js';

const TICK_INTERVAL_MS = 60_000; // 60-second tick
const FUNCTION_TIMEOUT_MS = 30_000; // 30s per scheduled run

/**
 * Cron Scheduler — the autonomous tick loop.
 *
 * Every 60 seconds, checks all enabled jobs whose `next_run_at` has passed.
 * For each due job:
 *   1. Fetch the linked Vortex Function source
 *   2. Compile + execute it in the VM sandbox with the job's payload
 *   3. Record the result (success / error / timeout) in vortex_cron_runs
 *   4. Schedule the next run via the cron expression
 *
 * Jobs with a null function_name are skipped (scheduled SQL is a future
 * capability — the scheduler currently requires a linked function).
 *
 * The scheduler starts when `start()` is called and stops on `stop()`.
 * It's designed to be resilient — a failed job never crashes the loop.
 */
export class CronScheduler {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private _tickCount = 0;

  constructor(private readonly ctx: AppContext) {}

  /** Start the tick loop. Safe to call multiple times — no-op if already running. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => {
      void this.tick();
    }, TICK_INTERVAL_MS);

    // Run an immediate tick so newly-created jobs with imminent next_run_at
    // get picked up without waiting up to 60s.
    void this.tick();

    // eslint-disable-next-line no-console
    console.log(`[vortex] cron scheduler started (tick every ${TICK_INTERVAL_MS / 1000}s)`);
  }

  /** Stop the tick loop. Safe to call when not running. */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    // eslint-disable-next-line no-console
    console.log('[vortex] cron scheduler stopped');
  }

  get isRunning(): boolean {
    return this.running;
  }

  get tickCount(): number {
    return this._tickCount;
  }

  /** One tick: find due jobs and execute them with atomic claiming + lifecycle enforcement. */
  async tick(): Promise<void> {
    this._tickCount++;
    const now = new Date();
    const cron = new CronService(this.ctx.db);

    // Daily housekeeping: prune expired backups every ~1440 ticks (24h at 1m interval)
    if (this._tickCount % 1440 === 0) {
      try {
        const pruned = await this.ctx.backups.pruneExpired();
        if (pruned) console.log(`[vortex] pruned ${pruned} expired backups`);
      } catch {}
    }

    let dueJobs: CronJobRow[];
    try {
      dueJobs = await cron.claimDueJobs(now);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[vortex] cron: failed to claim due jobs:', err);
      return;
    }

    for (const job of dueJobs) {
      await this.executeJobRow(job);
    }

    // Opportunistic lifecycle enforcement every ~5 ticks (5 min) — storage TTLs
    if (this._tickCount % 5 === 0) {
      try { await this.enforceLifecycle(); } catch {}
    }
    // E2E message auto-expiry: purge undelivered messages older than 30 days (expires_at)
    if (this._tickCount % 60 === 0) {
      try { await this.ctx.db('e2e_messages').where('expires_at', '<', this.ctx.db.fn.now()).del(); } catch {}
    }
  }

  private async enforceLifecycle(): Promise<void> {
    try {
      const policies: any[] = await this.ctx.db('lifecycle_policies').where({ enabled: true });
      for (const p of policies) {
        const cond: any = typeof p.conditions === 'string' ? JSON.parse(p.conditions) : p.conditions;
        const maxAgeDays = cond?.ageDays?.gt ?? cond?.age_days?.gt;
        if (p.resource === 'storage' && maxAgeDays && typeof maxAgeDays === 'number') {
          const cutoff = new Date(Date.now() - maxAgeDays * 24 * 60 * 60 * 1000);
          const old = await this.ctx.db('storage_objects').where('created_at', '<', cutoff).select('key');
          let deleted = 0;
          for (const o of old) {
            try {
              await this.ctx.storage.delete(o.key);
              await this.ctx.db('storage_objects').where({ key: o.key }).del();
              this.ctx.edgeCache.delete(`storage:public:${o.key}`);
              deleted++;
            } catch {}
          }
          if (deleted) {
            await this.ctx.db('lifecycle_runs').insert({ policy_id: p.id, resource: p.resource, action: p.action, matched: old.length, affected: deleted, details: JSON.stringify({ cutoff: cutoff.toISOString() }) });
          }
        }
      }
    } catch {}
  }

  /**
   * Trigger a specific job by name. Used by the manual-trigger API endpoint.
   * Returns the execution result.
   */
  async triggerJob(jobName: string, payloadOverride?: Record<string, unknown>): Promise<{
    status: 'success' | 'error' | 'timeout';
    result: Record<string, unknown> | null;
    errorMessage: string | null;
    durationMs: number;
  }> {
    const cron = new CronService(this.ctx.db);
    const job = await cron.requireOwned(jobName, 'system', true);
    return this.executeJobRow(job, payloadOverride);
  }

  /** Execute a single job row. Core logic shared by tick and trigger. */
  private async executeJobRow(
    job: CronJobRow,
    payloadOverride?: Record<string, unknown>,
  ): Promise<{
    status: 'success' | 'error' | 'timeout';
    result: Record<string, unknown> | null;
    errorMessage: string | null;
    durationMs: number;
  }> {
    const startedAt = Date.now();
    const cron = new CronService(this.ctx.db);

    // Built-in job types (Supabase parity: scheduled backups without a Vortex Function)
    const payload = (payloadOverride ?? job.payload ?? {}) as Record<string, unknown>;
    if (!job.function_name && payload.action === 'backup') {
      try {
        const name = (payload.name as string) ?? `scheduled-${job.name}`;
        const retentionDays = typeof payload.retentionDays === 'number' ? payload.retentionDays : 7;
        const created = await this.ctx.backups.create(name, 'full', 'system', { retentionDays, triggerType: 'scheduled' });
        await this.ctx.backups.runBackup(created.id);
        const bk = await this.ctx.backups.get(created.id);
        const ok = bk?.status === 'completed';
        await cron.markRun(job, ok ? 'success' : 'error', ok ? { backupId: created.id } : null, ok ? null : bk?.error ?? 'backup failed', Date.now() - startedAt);
        return { status: ok ? 'success' : 'error', result: ok ? { backupId: created.id } : null, errorMessage: ok ? null : bk?.error ?? 'backup failed', durationMs: Date.now() - startedAt };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await cron.markRun(job, 'error', null, msg, Date.now() - startedAt);
        return { status: 'error', result: null, errorMessage: msg, durationMs: Date.now() - startedAt };
      }
    }

    if (!job.function_name) {
      await cron.markRun(job, 'error', null, 'No function linked to this cron job', 0);
      return { status: 'error', result: null, errorMessage: 'No function linked', durationMs: 0 };
    }

    const functions = new FunctionsService(this.ctx.db);
    const fnRow = await functions.getForInvoke(job.function_name);
    if (!fnRow) {
      await cron.markRun(job, 'error', null, `Function "${job.function_name}" not found`, 0);
      return {
        status: 'error',
        result: null,
        errorMessage: `Function "${job.function_name}" not found`,
        durationMs: 0,
      };
    }

    // Execute via the IsolateSandbox (compile + run in one sandboxed call)
    let handler;
    try {
      handler = fnRow.source; // source string passed to executeFunction
    } catch (err) {
      const msg = err instanceof FunctionCompileError ? err.message : (err as Error).message;
      await cron.markRun(job, 'error', null, `Compile error: ${msg}`, 0);
      return { status: 'error', result: null, errorMessage: msg, durationMs: 0 };
    }

    const queryService = new QueryService(this.ctx.db, new RbacService(this.ctx.db), this.ctx.bus);
    const fnRequest: FunctionRequest = {
      method: 'SCHEDULED',
      path: `/cron/${job.name}`,
      query: {},
      headers: { 'content-type': 'application/json', 'x-vortex-cron': job.name },
      body: payloadOverride ?? job.payload ?? null,
      user: null,
    };

    const sandboxGlobals: FnSandboxGlobals = {
      data: {
        query: (table, q = {}) => queryService.select({ userId: 'system', role: 'admin' }, table, q as never),
        insert: (table, rows) => queryService.insert({ userId: 'system', role: 'admin' }, table, rows),
        update: (table, patch, filters = []) =>
          queryService.update({ userId: 'system', role: 'admin' }, table, patch, filters as never),
        delete: (table, filters) => queryService.delete({ userId: 'system', role: 'admin' }, table, filters as never),
      },
      storage: {
        get: async (key) => {
          const object = await this.ctx.storage.get(key);
          return { size: object.size, contentType: object.contentType, body: object.body.toString('base64') };
        },
        put: async (key, body, contentType = 'text/plain') => {
          const result = await this.ctx.storage.put({
            key,
            body: Buffer.from(body, 'utf8'),
            contentType,
          });
          return { key: result.key, size: result.size };
        },
        list: async (prefix = '') => {
          const keys = await this.ctx.storage.list(prefix, 1000);
          return keys.map((key) => ({ key }));
        },
      },
      env: {},
    };

    try {
      const outcome = await executeFunction(handler, fnRequest, sandboxGlobals, FUNCTION_TIMEOUT_MS);
      const durationMs = Date.now() - startedAt;

      let result: Record<string, unknown> | null = null;
      if (outcome.body.length > 0) {
        try {
          result = JSON.parse(outcome.body.toString('utf8')) as Record<string, unknown>;
        } catch {
          result = { body: outcome.body.toString('utf8').slice(0, 2000) };
        }
      }

      await cron.markRun(job, 'success', result, null, durationMs);
      return { status: 'success', result, errorMessage: null, durationMs };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const isTimeout = err instanceof FunctionTimeoutError;
      const status = isTimeout ? 'timeout' : 'error';
      const message = (err as Error).message;
      await cron.markRun(job, status, null, message, durationMs);
      return { status, result: null, errorMessage: message, durationMs };
    }
  }
}
