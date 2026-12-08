import { Router } from 'express';
import { raw } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { verifyToken, type TokenConfig } from '../auth/tokens.js';
import { QueryService } from '../db/query.service.js';
import { RbacService } from '../db/rbac.js';
import { FunctionsService } from './functions.service.js';
import { WebhookService } from '../webhooks/webhook.service.js';
import {
  executeFunction,
  FunctionCompileError,
  FunctionTimeoutError,
  type FnSandboxGlobals,
} from './runtime.js';
import { FunctionQuota, QuotaExceededError } from './quota.js';
import type { FunctionRequest } from './functions.types.js';

let webhookService: WebhookService | null = null;

function getWebhookService(ctx: AppContext): WebhookService {
  if (!webhookService) {
    webhookService = new WebhookService(ctx.db, {
      publicAppUrl: ctx.env.publicAppUrl,
    });
  }
  return webhookService;
}

async function deliverWebhook(
  ctx: AppContext,
  event: string,
  data: Record<string, unknown>,
  appId?: string | null,
): Promise<void> {
  try {
    await getWebhookService(ctx).deliver(event, data, appId);
  } catch {
    // Webhook delivery failures must never break the request
  }
}

const createSchema = z.object({
  name: z.string().min(1).max(40),
  source: z.string().min(1).max(200_000),
  title: z.string().max(120).optional(),
});

const patchSchema = z.object({
  source: z.string().min(1).max(200_000).optional(),
  title: z.string().max(120).optional(),
  status: z.enum(['active', 'paused']).optional(),
});

/** Cold-start metrics (in-memory ring → also persisted to function_metrics table). */
const fnMetrics: { name: string; durationMs: number; coldStart: boolean; at: number }[] = [];
function recordMetric(name: string, durationMs: number, coldStart: boolean) {
  fnMetrics.push({ name, durationMs, coldStart, at: Date.now() });
  if (fnMetrics.length > 5000) fnMetrics.shift();
}
async function persistMetric(db: any, name: string, durationMs: number, coldStart: boolean, error: boolean) {
  try { await db('function_metrics').insert({ function_name: name, duration_ms: durationMs, cold_start: coldStart, error }); } catch {}
}

/** Management API — `/v1/functions`. */
export function createFunctionsRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const service = new FunctionsService(ctx.db);

  /** POST /v1/functions — deploy a function. */
  router.post('/', auth, validateBody(createSchema), async (req, res, next) => {
    try {
      const fn = await service.create(
        req.auth!.sub,
        req.body.name,
        req.body.source,
        req.body.title,
      );
      void deliverWebhook(ctx, 'functions.deploy', {
        function: { name: fn.name, title: fn.title, status: fn.status },
      }, req.tenant?.id ?? null);
      res.status(201).json({ function: fn });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/functions — list my functions. */
  router.get('/', auth, async (req, res, next) => {
    try {
      const functions = await service.list(req.auth!.sub, req.auth!.role === 'admin');
      res.json({ functions });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/functions/:name — details incl. source. */
  router.get('/:name', auth, async (req, res, next) => {
    try {
      const row = await service.requireOwned(
        req.params.name!,
        req.auth!.sub,
        req.auth!.role === 'admin',
      );
      res.json({
        function: {
          id: row.id,
          name: row.name,
          title: row.title,
          status: row.status,
          ownerId: row.owner_id,
          createdAt: row.created_at.toISOString(),
          updatedAt: row.updated_at.toISOString(),
        },
        source: row.source,
      });
    } catch (err) {
      next(err);
    }
  });

  /** PATCH /v1/functions/:name — update source/title/status. */
  router.patch('/:name', auth, validateBody(patchSchema), async (req, res, next) => {
    try {
      const fn = await service.update(
        req.params.name!,
        req.auth!.sub,
        req.auth!.role === 'admin',
        req.body,
      );
      res.json({ function: fn });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/functions/metrics — p50/p99 cold-start dashboard (admin; DB-persisted + ring). */
  router.get('/metrics', auth, async (req, res, next) => {
    try {
      const name = String(req.query.name ?? '');
      // Prefer DB for history; fallback to ring
      let rows: any[] = [];
      try {
        const q = ctx.db('function_metrics').orderBy('created_at','desc').limit(2000);
        if (name) q.where('function_name', name);
        rows = await q;
      } catch {}
      const source = rows.length ? rows.map((r:any)=>({ durationMs: r.duration_ms, coldStart: !!r.cold_start, at: new Date(r.created_at).getTime() })) : fnMetrics.filter(m=> !name || m.name===name);
      const slice = source;
      const sorted = [...slice].map(m => m.durationMs).sort((a,b)=>a-b);
      const p = (q:number) => sorted.length ? sorted[Math.floor(sorted.length*q)] : null;
      res.json({ count: slice.length, persisted: rows.length>0, p50: p(0.5), p95: p(0.95), p99: p(0.99), coldStarts: slice.filter((m:any)=>m.coldStart).length, recent: slice.slice(-20) });
    } catch (err) { next(err); }
  });

  /** DELETE /v1/functions/:name — remove a function. */
  router.delete('/:name', auth, async (req, res, next) => {
    try {
      await service.remove(req.params.name!, req.auth!.sub, req.auth!.role === 'admin');
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const FUNCTION_TIMEOUT_MS = 5_000;

/** Public invocation — `ALL /functions/:name` (no auth required). */
export function createPublicFunctionRoutes(ctx: AppContext): Router {
  const router = Router();
  const service = new FunctionsService(ctx.db);
  const queryService = new QueryService(ctx.db, new RbacService(ctx.db), ctx.bus);
  const quota = new FunctionQuota();

  // Body size limit for function invocations — prevents memory exhaustion
  // from large payloads sent to user-defined functions.
  const bodyParser = raw({ type: '*/*', limit: '5mb' });

  router.all('/:name', bodyParser, async (req, res, next) => {
    try {
      const row = await service.getForInvoke(String(req.params.name ?? ''));
      if (!row || row.status !== 'active') {
        throw ApiError.notFound('Function not found');
      }

      // Optional caller identity — anonymous invocations are allowed.
      // Bearer-only (matches bearerFrom): the x-vortex-token fallback was
      // removed for CSRF protection — see middleware/auth.ts.
      let user: FunctionRequest['user'] = null;
      const header = req.header('authorization') ?? '';
      const rawToken = header.toLowerCase().startsWith('bearer ')
        ? header.slice(7).trim()
        : null;
      if (rawToken) {
        try {
          const claims = verifyToken(rawToken, ctx.env.jwt as TokenConfig);
          user = { sub: claims.sub, role: claims.role, email: claims.email, meta: claims.meta };
        } catch {
          user = null;
        }
      }

      const query: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.query)) {
        if (typeof v === 'string') query[k] = v;
      }

      const fnRequest: FunctionRequest = {
        method: req.method,
        path: req.path,
        query,
        headers: {
          'content-type': req.header('content-type') ?? '',
          'user-agent': req.header('user-agent') ?? '',
        },
        body: req.body ?? null,
        user,
      };

      // Service-level helpers — functions get scoped to their owner's data.
      // Anonymous callers get a restricted actor (not admin) so they cannot
      // read/write arbitrary tables. The function owner retains access to
      // their own data; admins retain full access.
      const isAdminCaller = user?.role === 'admin';
      const serviceActor = {
        userId: user?.sub ?? row.owner_id ?? 'system',
        role: isAdminCaller ? 'admin' : 'user',
      };
      const sandboxGlobals: FnSandboxGlobals = {
        data: {
          query: (table, q = {}) => queryService.select(serviceActor, table, q as never),
          insert: (table, rows) => queryService.insert(serviceActor, table, rows),
          update: (table, patch, filters = []) =>
            queryService.update(serviceActor, table, patch, filters as never),
          delete: (table, filters) => queryService.delete(serviceActor, table, filters as never),
        },
        storage: {
          get: async (key) => {
            const object = await ctx.storage.get(key);
            return { size: object.size, contentType: object.contentType, body: object.body.toString('base64') };
          },
          put: async (key, body, contentType = 'text/plain') => {
            const result = await ctx.storage.put({
              key,
              body: Buffer.from(body, 'utf8'),
              contentType,
            });
            return { key: result.key, size: result.size };
          },
          list: async (prefix = '') => {
            const keys = await ctx.storage.list(prefix, 1000);
            return keys.map((key) => ({ key }));
          },
        },
        env: Object.fromEntries(
          Object.entries(process.env).filter(
            ([k]) => k.startsWith('VORTEX_FN_') || k.startsWith('FN_'),
          ),
        ) as Record<string, string>,
      };

      // Check invocation quota before executing
      const callerId = user?.sub ?? req.ip ?? null;
      const isAdmin = user?.role === 'admin';
      try {
        quota.check(callerId, isAdmin);
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          throw new ApiError(429, 'function_quota_exceeded', err.message);
        }
        throw err;
      }

      // Execute via the IsolateSandbox (isolated-vm or hardened node:vm)
      const t0 = Date.now();
      const outcome = await executeFunction(
        row.source,
        fnRequest,
        sandboxGlobals,
        FUNCTION_TIMEOUT_MS,
      );
      recordMetric(row.name, Date.now() - t0, (outcome as any).coldStart ?? false);
      void persistMetric(ctx.db, row.name, Date.now() - t0, (outcome as any).coldStart ?? false, false);

      for (const [k, v] of Object.entries(outcome.headers)) res.setHeader(k, v);
      res.setHeader('x-vortex-function', row.name);
      res.status(outcome.status);
      if (outcome.body.length === 0) {
        res.end();
      } else {
        res.send(outcome.body);
      }
    } catch (err) {
      if (err instanceof FunctionTimeoutError) {
        next(new ApiError(508, 'function_timeout', err.message));
        return;
      }
      if (err instanceof FunctionCompileError) {
        next(new ApiError(400, 'function_compile_error', err.message));
        return;
      }
      if (err instanceof QuotaExceededError) {
        next(new ApiError(429, 'function_quota_exceeded', err.message));
        return;
      }
      next(err);
    }
  });

  return router;
}
