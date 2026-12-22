import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createAuditService } from './audit.service.js';
import type { TokenConfig } from '../auth/tokens.js';

const auditLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
function adminOnly(req: { auth?: { role?: string } }, _res: unknown, next: (e?: unknown) => void): void {
  if (req.auth?.role !== 'admin') { next(ApiError.forbidden('Audit log requires admin')); return; }
  next();
}

const listQuerySchema = z.object({
  userId: z.string().optional(),
  action: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

const statsQuerySchema = z.object({
  userId: z.string().optional(),
});

/** `/v1/audit` — audit log is admin-only append-only with hash chain (6/13 hardened). */
export function createAuditRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);
  const service = createAuditService(ctx.db);

  /** GET /v1/audit/log — list audit entries (admin only, 60/min). */
  router.get('/log', auth, adminOnly, auditLimiter, async (req, res, next) => {
    try {
      const parsed = listQuerySchema.parse(req.query);
      const entries = await service.list({
        userId: parsed.userId,
        action: parsed.action,
        limit: parsed.limit ?? 50,
        offset: parsed.offset ?? 0,
      });
      res.json({ entries, count: entries.length, retention: '90d', appendOnly: true });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/audit/stats — audit statistics (admin only). */
  router.get('/stats', auth, adminOnly, auditLimiter, async (req, res, next) => {
    try {
      const parsed = statsQuerySchema.parse(req.query);
      const stats = await service.stats(parsed.userId ?? req.auth!.sub);
      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
