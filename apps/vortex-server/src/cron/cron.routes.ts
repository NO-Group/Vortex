import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { CronService } from './cron.service.js';

const cronLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many cron changes (30/15m)' } });
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'cron', resourceId: id, metadata: meta })).catch(() => {});
}

const createSchema = z.object({
  name: z.string().min(2).max(40),
  functionName: z.string().min(1).max(40).nullable().optional(),
  cronExpression: z.string().min(1).max(100),
  payload: z.record(z.string(), z.unknown()).nullable().optional(),
});

const patchSchema = z.object({
  functionName: z.string().min(1).max(40).nullable().optional(),
  cronExpression: z.string().min(1).max(100).optional(),
  payload: z.record(z.string(), z.unknown()).nullable().optional(),
  status: z.enum(['enabled', 'disabled']).optional(),
});

const triggerSchema = z.object({
  payload: z.record(z.string(), z.unknown()).nullable().optional(),
});

/** Management API — `/v1/cron/jobs`. */
export function createCronRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);
  const service = new CronService(ctx.db);

  /** POST /v1/cron/jobs — create a scheduled job (30/15m, 10/user cap, 1m min). */
  router.post('/jobs', auth, cronLimiter, validateBody(createSchema), async (req, res, next) => {
    try {
      const job = await service.create(req.auth!.sub, req.body);
      seam(ctx, req, 'create', job.id, { name: job.name, cron: job.cronExpression });
      res.status(201).json({ job });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/cron/jobs — list scheduled jobs. */
  router.get('/jobs', auth, async (req, res, next) => {
    try {
      const isAdmin = req.auth!.role === 'admin';
      const jobs = await service.list(req.auth!.sub, isAdmin);
      res.json({ jobs });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/cron/jobs/:name — get a single job. */
  router.get('/jobs/:name', auth, async (req, res, next) => {
    try {
      const isAdmin = req.auth!.role === 'admin';
      const job = await service.get(req.params.name!, req.auth!.sub, isAdmin);
      res.json({ job });
    } catch (err) {
      next(err);
    }
  });

  /** PUT /v1/cron/jobs/:name — update a job (expression, payload, status). */
  router.patch('/jobs/:name', auth, cronLimiter, validateBody(patchSchema), async (req, res, next) => {
    try {
      const isAdmin = req.auth!.role === 'admin';
      const job = await service.update(
        req.params.name!,
        req.auth!.sub,
        isAdmin,
        req.body,
      );
      seam(ctx, req, 'update', job.id, req.body);
      res.json({ job });
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/cron/jobs/:name — remove a job and its run history. */
  router.delete('/jobs/:name', auth, cronLimiter, async (req, res, next) => {
    try {
      const isAdmin = req.auth!.role === 'admin';
      await service.remove(req.params.name!, req.auth!.sub, isAdmin);
      seam(ctx, req, 'delete', req.params.name!, {});
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/cron/jobs/:name/trigger — manually trigger a job immediately. */
  router.post('/jobs/:name/trigger', auth, cronLimiter, validateBody(triggerSchema.optional()), async (req, res, next) => {
    try {
      const scheduler = ctx.cronScheduler;
      if (!scheduler) throw new Error('Cron scheduler not initialized');

      // Verify ownership before triggering — non-admins may only trigger
      // their own jobs.
      const isAdmin = req.auth!.role === 'admin';
      await service.requireOwned(req.params.name!, req.auth!.sub, isAdmin);

      const payloadOverride = req.body?.payload;
      const triggerResult = await scheduler.triggerJob(req.params.name!, payloadOverride);
      res.json({
        job: await service.get(req.params.name!, req.auth!.sub, isAdmin),
        result: triggerResult.result,
        status: triggerResult.status,
        durationMs: triggerResult.durationMs,
        errorMessage: triggerResult.errorMessage,
      });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/cron/jobs/:name/runs — list execution history for a job. */
  router.get('/jobs/:name/runs', auth, async (req, res, next) => {
    try {
      const isAdmin = req.auth!.role === 'admin';
      const rawLimit = req.query.limit ? Number(req.query.limit) : 50;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 50;
      const runs = await service.listRuns(
        req.params.name!,
        req.auth!.sub,
        isAdmin,
        limit,
      );
      res.json({ runs });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/cron/scheduler — scheduler status. */
  router.get('/scheduler', auth, async (_req, res, next) => {
    try {
      const scheduler = ctx.cronScheduler;
      res.json({
        running: scheduler?.isRunning ?? false,
        tickCount: scheduler?.tickCount ?? 0,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
