import type { Knex } from 'knex';
import type { CronJob, CronJobCreate, CronJobUpdate, CronRun } from '@vortex/core';
import { ApiError } from '../errors.js';
import cronParser from 'cron-parser';

// cron-parser v4 used `parseExpression`, v5 uses `CronExpressionParser.parse`.
// Support both for smooth upgrade without breaking existing installs.
const parseExpression: (expr: string, opts?: { currentDate?: Date }) => { next: () => { toDate: () => Date } } =
  // @ts-ignore v5 compat
  (cronParser as unknown as { parseExpression?: typeof cronParser.CronExpressionParser.parse }).parseExpression
  ?? (cronParser as unknown as { CronExpressionParser?: { parse: unknown } }).CronExpressionParser?.parse as never
  ?? (cronParser as unknown as { default?: { parse: unknown } }).default?.parse as never
  ?? (() => { throw new Error('cron-parser: no parseExpression found'); }) as never;

interface CronJobRow {
  id: string;
  user_id: string;
  name: string;
  function_name: string | null;
  cron_expression: string;
  payload: Record<string, unknown> | null;
  status: string;
  last_run_at: Date | null;
  next_run_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export type { CronJobRow };

interface CronRunRow {
  id: string;
  job_id: string;
  function_name: string | null;
  status: string;
  error_message: string | null;
  result: Record<string, unknown> | null;
  duration_ms: number | null;
  started_at: Date;
  completed_at: Date | null;
}

function toJob(row: CronJobRow): CronJob {
  return {
    id: row.id,
    name: row.name,
    functionName: row.function_name,
    cronExpression: row.cron_expression,
    payload: row.payload,
    status: row.status as 'enabled' | 'disabled',
    lastRunAt: row.last_run_at?.toISOString() ?? null,
    nextRunAt: row.next_run_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function toRun(row: CronRunRow): CronRun {
  return {
    id: row.id,
    jobId: row.job_id,
    functionName: row.function_name,
    status: row.status as CronRun['status'],
    errorMessage: row.error_message,
    result: row.result,
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
    startedAt: row.started_at.toISOString(),
    completedAt: row.completed_at?.toISOString() ?? null,
  };
}

const CRON_NAME = /^[a-z0-9][a-z0-9-]{1,38}$/;

const SHELL_CHARS = /[;|&`$(){}<>!\\]/;
const SAFE_FN = /^[a-zA-Z0-9_-]{1,40}$/;

/** Validate a cron expression and return the next run time after `from`. 9/13 hardening: enforce 1-min minimum interval. */
export function validateCronExpression(expr: string, from: Date = new Date()): Date {
  if (SHELL_CHARS.test(expr) || expr.includes('\n') || expr.includes('\0')) throw ApiError.badRequest('Invalid cron expression: shell characters not allowed');
  const fields = expr.trim().split(/\\s+/);
  if (fields.length !== 5) throw ApiError.badRequest('Cron must be 5-field: "min hour day month weekday" (min interval 1m)');
  try {
    const interval = parseExpression(expr);
    const nxt = interval.next().toDate();
    const second = interval.next().toDate();
    if (second.getTime() - nxt.getTime() < 50_000) throw ApiError.badRequest('Cron interval must be >= 1 minute');
    return nxt;
  } catch (e) {
    if ((e as Error).message?.includes('interval must be')) throw e;
    throw ApiError.badRequest(
      `Invalid cron expression: "${expr}". Use standard 5-field format: "min hour day month weekday"`,
    );
  }
}

function validateJobName(name: string): string {
  const trimmed = name.trim().toLowerCase();
  if (!CRON_NAME.test(trimmed)) {
    throw ApiError.badRequest(
      'Job name must be 2-39 chars of lowercase letters, digits, and dashes',
    );
  }
  return trimmed;
}

function validateFunctionName(fn: string): void {
  if (!SAFE_FN.test(fn)) throw ApiError.badRequest('Function name must be 1-40 chars alphanumeric/_/-');
  if (SHELL_CHARS.test(fn)) throw ApiError.badRequest('Function name contains invalid characters');
}

function validatePayload(payload: Record<string, unknown> | null): void {
  if (!payload) return;
  if (JSON.stringify(payload).length > 4096) throw ApiError.badRequest('Payload too large (max 4k)');
  for (const [k, v] of Object.entries(payload)) {
    if (SHELL_CHARS.test(k)) throw ApiError.badRequest(`Payload key "${k}" contains invalid characters`);
    if (typeof v === 'string' && /[;|&`$]/.test(v)) throw ApiError.badRequest(`Payload value for "${k}" contains shell characters`);
  }
}

/** Cron job registry — CRUD + execution history. */
export class CronService {
  constructor(private readonly db: Knex) {}

  async create(userId: string, input: CronJobCreate): Promise<CronJob> {
    const name = validateJobName(input.name);
    if (input.functionName) validateFunctionName(input.functionName);
    validatePayload(input.payload ?? null);
    // 9/13: 10 jobs/user cap
    const countRow = await this.db<CronJobRow>('vortex_cron_jobs').where({ user_id: userId }).count({ c: '*' }).first() as unknown as { c: string };
    if (Number(countRow?.c ?? 0) >= 10) throw ApiError.badRequest('Job limit reached (10 per user)');

    // Validate cron expression early.
    const nextRun = validateCronExpression(input.cronExpression);

    const existing = await this.db<CronJobRow>('vortex_cron_jobs')
      .where({ user_id: userId, name })
      .first();
    if (existing) throw ApiError.conflict(`Cron job "${name}" already exists`);

    const [row] = await this.db<CronJobRow>('vortex_cron_jobs')
      .insert({
        user_id: userId,
        name,
        function_name: input.functionName ?? null,
        cron_expression: input.cronExpression,
        payload: input.payload ?? null,
        status: 'enabled',
        next_run_at: nextRun,
      })
      .returning('*');
    return toJob(row!);
  }

  async list(userId: string, isAdmin: boolean): Promise<CronJob[]> {
    const query = this.db<CronJobRow>('vortex_cron_jobs').orderBy('created_at', 'desc');
    if (!isAdmin) query.where({ user_id: userId });
    return (await query).map(toJob);
  }

  async get(name: string, userId: string, isAdmin: boolean): Promise<CronJob> {
    const row = await this.requireOwned(name, userId, isAdmin);
    return toJob(row);
  }

  async requireOwned(name: string, userId: string, isAdmin: boolean): Promise<CronJobRow> {
    const row = await this.db<CronJobRow>('vortex_cron_jobs')
      .where({ name })
      .first();
    if (!row) throw ApiError.notFound(`Cron job "${name}" not found`);
    if (!isAdmin && row.user_id !== userId) {
      throw ApiError.forbidden('You do not own this cron job');
    }
    return row;
  }

  async update(
    name: string,
    userId: string,
    isAdmin: boolean,
    patch: CronJobUpdate,
  ): Promise<CronJob> {
    const row = await this.requireOwned(name, userId, isAdmin);
    const updates: Record<string, unknown> = { updated_at: new Date() };

    if (patch.functionName !== undefined) {
      if (patch.functionName) validateFunctionName(patch.functionName);
      updates.function_name = patch.functionName;
    }
    if (patch.cronExpression !== undefined) {
      updates.cron_expression = patch.cronExpression;
      updates.next_run_at = validateCronExpression(patch.cronExpression);
    }
    if (patch.payload !== undefined) {
      validatePayload(patch.payload as Record<string, unknown> | null);
      updates.payload = patch.payload;
    }
    if (patch.status !== undefined) {
      updates.status = patch.status;
      if (patch.status === 'enabled') {
        updates.next_run_at = validateCronExpression(row.cron_expression);
      } else {
        updates.next_run_at = null;
      }
    }

    const [updated] = await this.db<CronJobRow>('vortex_cron_jobs')
      .where({ id: row.id })
      .update(updates)
      .returning('*');
    return toJob(updated!);
  }

  async remove(name: string, userId: string, isAdmin: boolean): Promise<void> {
    const row = await this.requireOwned(name, userId, isAdmin);
    await this.db('vortex_cron_jobs').where({ id: row.id }).del();
  }

  /** Get all enabled jobs due for execution before `deadline`. Atomically claim them with lease to prevent duplicate execution across instances/ticks. */
  async claimDueJobs(deadline: Date): Promise<CronJobRow[]> {
    // Use transaction with SELECT FOR UPDATE SKIP LOCKED to atomically claim jobs
    return this.db.transaction(async (trx) => {
      const due = await trx<CronJobRow>('vortex_cron_jobs')
        .where('status', 'enabled')
        .where('next_run_at', '<=', deadline)
        .orderBy('next_run_at', 'asc')
        .forUpdate()
        .skipLocked();
      
      if (due.length === 0) return [];
      
      // Advance next_run_at immediately to prevent other tickers claiming same job
      for (const job of due) {
        try {
          const nextRun = validateCronExpression(job.cron_expression);
          await trx('vortex_cron_jobs').where({ id: job.id }).update({ last_run_at: new Date(), next_run_at: nextRun });
        } catch {
          await trx('vortex_cron_jobs').where({ id: job.id }).update({ status: 'disabled', next_run_at: null });
        }
      }
      return due;
    });
  }

  /** Get all enabled jobs due for execution before `deadline`. @deprecated Use claimDueJobs */
  async getDueJobs(deadline: Date): Promise<CronJobRow[]> {
    return this.db<CronJobRow>('vortex_cron_jobs')
      .where('status', 'enabled')
      .where('next_run_at', '<=', deadline)
      .orderBy('next_run_at', 'asc');
  }

  /** Mark a job as run and schedule its next occurrence. */
  async markRun(
    jobRow: CronJobRow,
    status: 'success' | 'error' | 'timeout',
    result: Record<string, unknown> | null,
    errorMessage: string | null,
    durationMs: number,
  ): Promise<void> {
    const now = new Date();
    await this.db<CronRunRow>('vortex_cron_runs')
      .insert({
        job_id: jobRow.id,
        function_name: jobRow.function_name,
        status,
        error_message: errorMessage,
        result,
        duration_ms: durationMs,
        started_at: now,
        completed_at: now,
      });

    // If job was claimed via claimDueJobs, next_run_at already advanced - only handle invalid cron case
    try {
      parseExpression(jobRow.cron_expression).next();
    } catch {
      await this.db('vortex_cron_jobs')
        .where({ id: jobRow.id })
        .update({ status: 'disabled', next_run_at: null });
    }
    // Note: successful runs don't need to advance next_run_at again - claimDueJobs already did
  }

  /** List execution history for a job. */
  async listRuns(
    jobName: string,
    userId: string,
    isAdmin: boolean,
    limit = 50,
  ): Promise<CronRun[]> {
    const job = await this.requireOwned(jobName, userId, isAdmin);
    const rows = await this.db<CronRunRow>('vortex_cron_runs')
      .where({ job_id: job.id })
      .orderBy('started_at', 'desc')
      .limit(Math.min(limit, 200));
    return rows.map(toRun);
  }
}
