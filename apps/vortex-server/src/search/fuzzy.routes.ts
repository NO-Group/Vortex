import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { metrics } from '../observability/metrics.service.js';
import { FuzzyService } from './fuzzy.service.js';

const fuzzySearchSchema = z.object({
  table: z.string().min(1).max(64),
  column: z.string().min(1).max(64),
  query: z.string().min(1).max(500),
  threshold: z.number().min(0).max(1).optional(),
  limit: z.number().int().positive().max(100).optional(),
});

const fuzzyIndexSchema = z.object({
  table: z.string().min(1).max(64),
  column: z.string().min(1).max(64),
});

export function createFuzzyRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new FuzzyService(ctx.db);

  router.post('/', auth, validateBody(fuzzySearchSchema), async (req, res, next) => {
    try {
      metrics.searchRequests.inc({ type: 'fuzzy' });
      const results = await svc.search(req.body);
      res.json({ results, count: results.length });
    } catch (err) { next(err); }
  });

  router.post('/index', auth, validateBody(fuzzyIndexSchema), async (req, res, next) => {
    try {
      const idx = await svc.createIndex(req.body.table, req.body.column);
      res.status(201).json(idx);
    } catch (err) { next(err); }
  });

  return router;
}
