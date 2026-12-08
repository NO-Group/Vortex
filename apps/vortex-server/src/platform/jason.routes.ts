import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';

/**
 * Jason routes — interconnection entry points.
 * Server never sees raw keys in plaintext logs; keys are in bearer or x-vortex-jason-key header.
 */
export function createJasonRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);

  // POST /v1/jason/seal — convert JSON to .jason (password mode, client can also do locally)
  router.post('/seal', auth, validateBody(z.object({
    data: z.unknown(),
    password: z.string().min(8).optional(),
  })), async (req, res, next) => {
    try {
      const { JasonService } = await import('./jason.service.js');
      const svc = new JasonService(ctx.db);
      const bytes = req.body.password
        ? await svc.sealExport(req.body.data, req.body.password)
        : await svc.sealBackup(req.body.data);
      res.setHeader('content-type', 'application/x-jason');
      res.setHeader('content-disposition', 'attachment; filename="export.jason"');
      res.send(Buffer.from(bytes));
    } catch (e) { next(e); }
  });

  // POST /v1/jason/open — decrypt .jason for server-side restores (requires ENCRYPTION_KEY or password)
  // Raw body: application/x-jason
  router.post('/open', auth, async (req, res, next) => {
    try {
      const chunks: Buffer[] = [];
      req.on('data', c => chunks.push(c));
      req.on('end', async () => {
        try {
          const buf = Buffer.concat(chunks);
          const { JasonService } = await import('./jason.service.js');
          const svc = new JasonService(ctx.db);
          const password = req.header('x-vortex-jason-password') ?? undefined;
          const data = await svc.unwrapForStorage(new Uint8Array(buf), { password });
          res.json({ data });
        } catch (e) { next(e); }
      });
    } catch (e) { next(e); }
  });

  return router;
}
