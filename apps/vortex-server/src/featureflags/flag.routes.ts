import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ApiError } from '../errors.js';
import { createFeatureFlagService } from './flag.service.js';
import type { TokenConfig } from '../auth/tokens.js';

const flagLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many flag changes (60/15m)' } });
const evalLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many evaluations (60/min)' } });
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'flags', resourceId: id, metadata: meta })).catch(() => {});
}

const createSchema = z.object({
  key: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  status: z.enum(['off', 'on', 'gradual']).optional(),
  rolloutPercentage: z.number().min(0).max(100).optional(),
  targeting: z.record(z.string(), z.unknown()).optional(),
  variants: z.array(z.record(z.string(), z.unknown())).optional(),
});

const updateSchema = z.object({
  description: z.string().max(500).optional(),
  status: z.enum(['off', 'on', 'gradual']).optional(),
  rolloutPercentage: z.number().min(0).max(100).optional(),
  targeting: z.record(z.string(), z.unknown()).optional(),
  variants: z.array(z.record(z.string(), z.unknown())).optional(),
});

const evaluateSchema = z.object({
  key: z.string().min(1).max(100),
});

/** `/v1/flags` — feature flags and remote config. */
export function createFlagRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);
  const service = createFeatureFlagService(ctx.db);

  /** POST /v1/flags — create a flag (server-side eval, no client override, audit, 60/15m). */
  router.post('/', auth, flagLimiter, validateBody(createSchema), async (req, res, next) => {
    try {
      const flag = await service.create(req.auth!.sub, req.body);
      seam(ctx, req, 'create', flag.id, { key: flag.key, status: flag.status });
      res.status(201).json({ flag });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/flags — list all flags for the authenticated user. */
  router.get('/', auth, async (req, res, next) => {
    try {
      const flags = await service.list(req.auth!.sub);
      res.json({ flags });
    } catch (err) {
      next(err);
    }
  });

  /** PATCH /v1/flags/:id — update a flag. */
  router.patch('/:id', auth, flagLimiter, validateBody(updateSchema), async (req, res, next) => {
    try {
      const flag = await service.update(req.auth!.sub, req.params.id!, req.body);
      if (!flag) {
        return res.status(404).json({ error: 'Flag not found' });
      }
      seam(ctx, req, 'update', flag.id, req.body);
      res.json({ flag });
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/flags/:id — delete a flag. */
  router.delete('/:id', auth, flagLimiter, async (req, res, next) => {
    try {
      const deleted = await service.delete(req.auth!.sub, req.params.id!);
      if (!deleted) {
        return res.status(404).json({ error: 'Flag not found' });
      }
      seam(ctx, req, 'delete', req.params.id!, {});
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/flags/evaluate?key= — evaluate a single flag (server-side, no override, 60/min). */
  router.get('/evaluate', auth, evalLimiter, async (req, res, next) => {
    try {
      const key = String(req.query.key ?? '');
      if (!key) throw ApiError.badRequest('Missing "key" query parameter');
      const result = await service.evaluate(key, req.auth!.sub, req.auth!.role);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/flags/evaluate-all — evaluate all flags for the current user. */
  router.get('/evaluate-all', auth, evalLimiter, async (req, res, next) => {
    try {
      const results = await service.evaluateAll(req.auth!.sub, req.auth!.role);
      res.json({ flags: results });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
