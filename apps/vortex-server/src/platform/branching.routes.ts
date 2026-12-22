import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';

function seam(ctx: AppContext, req: { auth?: { sub: string; role: string } }, action: string, resource: string, resourceId?: string | null, meta?: Record<string, unknown>) {
  import('./events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, action: action as never, resource, resourceId: resourceId ?? null, metadata: meta })).catch(() => {});
}

/**
 * Branching routes — Supabase parity for preview branches + PITR timeline.
 *
 * POST   /v1/platform/branches              create (admin)
 * GET    /v1/platform/branches              list
 * GET    /v1/platform/branches/:name        get one
 * DELETE /v1/platform/branches/:name        delete (admin)
 * GET    /v1/platform/pitr/timeline         PITR log
 */
export function createBranchingRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  router.use(auth);

  router.post('/branches', validateBody(z.object({
    name: z.string().min(2).max(31),
    sourceBranch: z.string().optional(),
    sourceBackupId: z.string().uuid().optional(),
    expiresInDays: z.number().int().min(1).max(90).optional(),
  })), async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
      const branch = await ctx.branching.create(req.body.name, {
        sourceBranch: req.body.sourceBranch,
        sourceBackupId: req.body.sourceBackupId,
        createdBy: req.auth!.sub,
        expiresInDays: req.body.expiresInDays ?? 7,
      });
      seam(ctx, req as never, 'create', 'branches', branch.id, { name: branch.name, schema: branch.schema_name });
      res.status(201).json(branch);
    } catch (err) { next(err); }
  });

  router.get('/branches', async (_req, res, next) => {
    try { res.json({ branches: await ctx.branching.list() }); } catch (err) { next(err); }
  });

  router.get('/branches/:name', async (req, res, next) => {
    try {
      const branch = await ctx.branching.get(req.params.name!);
      if (!branch) return res.status(404).json({ error: 'not_found' });
      res.json(branch);
    } catch (err) { next(err); }
  });

  router.delete('/branches/:name', async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
      await ctx.branching.remove(req.params.name!);
      seam(ctx, req as never, 'delete', 'branches', req.params.name!, {});
      res.json({ ok: true });
    } catch (err) { next(err); }
  });

  router.get('/pitr/timeline', async (req, res, next) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      res.json({ timeline: await ctx.branching.timeline(limit) });
    } catch (err) { next(err); }
  });

  return router;
}
