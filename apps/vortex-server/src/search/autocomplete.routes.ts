import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { metrics } from '../observability/metrics.service.js';
import { AutocompleteService } from './autocomplete.service.js';

const acSchema = z.object({
  table: z.string().min(1).max(64),
  column: z.string().min(1).max(64),
  prefix: z.string().min(1).max(200),
  limit: z.number().int().positive().max(50).optional(),
});
const acIndexSchema = z.object({
  table: z.string().min(1).max(64),
  column: z.string().min(1).max(64),
});

export function createAutocompleteRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new AutocompleteService(ctx.db);
  router.post('/', auth, validateBody(acSchema), async (req, res, next) => {
    try {
      metrics.searchRequests.inc({ type: 'autocomplete' });
      const results = await svc.search(req.body);
      res.json({ results, count: results.length });
    } catch (e) { next(e); }
  });
  router.post('/index', auth, validateBody(acIndexSchema), async (req, res, next) => {
    try { res.status(201).json(await svc.createIndex(req.body.table, req.body.column)); } catch (e) { next(e); }
  });
  return router;
}
