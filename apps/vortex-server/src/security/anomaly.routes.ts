import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { AnomalyService } from './anomaly.service.js';

export function createAnomalyRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const svc = new AnomalyService(ctx.db);

  router.post('/report', auth, validateBody(z.object({
    type: z.enum(['login_burst', 'api_abuse', 'query_anomaly', 'storage_abuse']),
    userId: z.string().optional(),
    ipAddress: z.string().optional(),
    severity: z.number().int().min(1).max(5).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })), async (req, res, next) => {
    try {
      const ev = await svc.report({
        type: req.body.type,
        userId: req.body.userId ?? (req as any).user?.id ?? null,
        ipAddress: req.body.ipAddress ?? req.ip ?? null,
        severity: req.body.severity,
        metadata: req.body.metadata,
      });
      res.status(201).json(ev);
    } catch (e) { next(e); }
  });

  router.get('/', auth, async (req, res, next) => {
    try {
      const events = await svc.list({
        type: req.query.type as any,
        status: req.query.status as any,
        userId: req.query.userId as string | undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
      });
      res.json({ events, count: events.length });
    } catch (e) { next(e); }
  });

  router.get('/stats', auth, async (req, res, next) => {
    try { res.json(await svc.stats()); } catch (e) { next(e); }
  });

  router.get('/:id', auth, async (req, res, next) => {
    try {
      const ev = await svc.get(req.params.id!);
      if (!ev) return res.status(404).json({ error: 'Anomaly not found' });
      res.json(ev);
    } catch (e) { next(e); }
  });

  router.patch('/:id', auth, validateBody(z.object({ status: z.enum(['open', 'resolved', 'dismissed']) })), async (req, res, next) => {
    try {
      await svc.updateStatus(req.params.id!, req.body.status);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  return router;
}
