import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { metrics } from '../observability/metrics.service.js';
import { RankingService } from './ranking.service.js';

const rankingSchema = z.object({
  table: z.string().min(1).max(64),
  rankColumn: z.string().min(1).max(64),
  filter: z.object({ column: z.string().min(1).max(64), value: z.string().max(500) }).optional(),
  limit: z.number().int().positive().max(100).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

export function createRankingRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new RankingService(ctx.db);
  router.post('/', auth, validateBody(rankingSchema), async (req, res, next) => {
    try {
      metrics.searchRequests.inc({ type: 'ranking' });
      const results = await svc.search(req.body);
      res.json({ results, count: results.length });
    } catch (e) { next(e); }
  });
  return router;
}
