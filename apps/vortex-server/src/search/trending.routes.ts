import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { metrics } from '../observability/metrics.service.js';
import { TrendingService } from './trending.service.js';

const trendingSchema = z.object({
  table: z.string().min(1).max(64),
  groupBy: z.string().min(1).max(64),
  timeColumn: z.string().min(1).max(64).optional(),
  windowHours: z.number().positive().max(720).optional(),
  limit: z.number().int().positive().max(100).optional(),
});

export function createTrendingRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new TrendingService(ctx.db);
  router.post('/', auth, validateBody(trendingSchema), async (req, res, next) => {
    try {
      metrics.searchRequests.inc({ type: 'trending' });
      const results = await svc.search(req.body);
      res.json({ results, count: results.length });
    } catch (e) { next(e); }
  });
  return router;
}
