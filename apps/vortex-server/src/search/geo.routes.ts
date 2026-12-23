import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { metrics } from '../observability/metrics.service.js';
import { GeoService } from './geo.service.js';

const geoSearchSchema = z.object({
  table: z.string().min(1).max(64),
  latCol: z.string().min(1).max(64),
  lngCol: z.string().min(1).max(64),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().positive().max(5_000_000).optional(),
  limit: z.number().int().positive().max(100).optional(),
});

const geoIndexSchema = z.object({
  table: z.string().min(1).max(64),
  latCol: z.string().min(1).max(64),
  lngCol: z.string().min(1).max(64),
});

export function createGeoRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new GeoService(ctx.db);

  router.post('/', auth, validateBody(geoSearchSchema), async (req, res, next) => {
    try {
      metrics.searchRequests.inc({ type: 'geo' });
      const results = await svc.search(req.body);
      res.json({ results, count: results.length });
    } catch (err) { next(err); }
  });

  router.post('/index', auth, validateBody(geoIndexSchema), async (req, res, next) => {
    try {
      const idx = await svc.createIndex(req.body.table, req.body.latCol, req.body.lngCol);
      res.status(201).json(idx);
    } catch (err) { next(err); }
  });

  return router;
}
