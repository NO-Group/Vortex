import { Router } from 'express';
import { renderPrometheus } from './metrics.service.js';

export function createMetricsRoutes(): Router {
  const router = Router();
  router.get('/metrics', (_req, res) => {
    res.type('text/plain; version=0.0.4; charset=utf-8').send(renderPrometheus());
  });
  return router;
}
