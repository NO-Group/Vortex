import { Router, raw } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { AppsService } from './apps.service.js';
import { WebhookService } from '../webhooks/webhook.service.js';
import { createCustomDomainRoutes } from '../customdomains/domain.routes.js';

const appsLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many app changes (30/15m)' } });
const fileLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many file uploads (60/min)' } });
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'apps', resourceId: id, metadata: meta })).catch(() => {});
}

let webhookService: WebhookService | null = null;

function getWebhookService(ctx: AppContext): WebhookService {
  if (!webhookService) {
    webhookService = new WebhookService(ctx.db, {
      publicAppUrl: ctx.env.publicAppUrl,
    });
  }
  return webhookService;
}

async function deliverWebhook(
  ctx: AppContext,
  event: string,
  data: Record<string, unknown>,
  appId?: string | null,
): Promise<void> {
  try {
    await getWebhookService(ctx).deliver(event, data, appId);
  } catch {
    // Webhook delivery failures must never break the request
  }
}

const createSchema = z.object({
  name: z.string().min(1).max(40),
  title: z.string().max(120).optional(),
});

/** Authenticated app-management API — `/v1/apps`. */
export function createAppsRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);
  const service = new AppsService(ctx.db, ctx.storage);

  const actor = (req: { auth?: { sub: string; role: string } }) => ({
    userId: req.auth!.sub,
    isAdmin: req.auth!.role === 'admin',
  });

  /** POST /v1/apps — create an app (30/15m, 10/user cap, audit). */
  router.post('/', auth, appsLimiter, validateBody(createSchema), async (req, res, next) => {
    try {
      const app = await service.create(req.auth!.sub, req.body.name, req.body.title);
      seam(ctx, req, 'create', app.id, { name: app.name });
      void deliverWebhook(ctx, 'apps.deploy', {
        app: { name: app.name, title: app.title },
      }, req.tenant?.id ?? null);
      res.status(201).json({ app });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/apps — list my apps. */
  router.get('/', auth, async (req, res, next) => {
    try {
      const apps = await service.list(req.auth!.sub, req.auth!.role === 'admin');
      res.json({ apps });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/apps/:name — app details + files. */
  router.get('/:name', auth, async (req, res, next) => {
    try {
      const { userId, isAdmin } = actor(req);
      const app = await service.requireOwned(req.params.name!, userId, isAdmin);
      const files = await service.listFiles(app.name);
      res.json({ app, files });
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/apps/:name — delete an app and its files (30/15m, audit). */
  router.delete('/:name', auth, appsLimiter, async (req, res, next) => {
    try {
      const { userId, isAdmin } = actor(req);
      await service.remove(req.params.name!, userId, isAdmin);
      seam(ctx, req, 'delete', req.params.name!, {});
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /v1/apps/:name/files?path=index.html — deploy one file (raw body).
   * A deployment is just repeated uploads; the last write per path wins.
   */
  router.post(
    '/:name/files',
    auth,
    fileLimiter,
    raw({ type: () => true, limit: '10mb' }),
    async (req, res, next) => {
      try {
        const { userId, isAdmin } = actor(req);
        const path = String(req.query.path ?? '');
        if (!path) throw ApiError.badRequest('Missing "path" query parameter');
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const file = await service.putFile(
          req.params.name!,
          userId,
          isAdmin,
          path,
          body,
          req.header('content-type') ?? undefined,
        );
        seam(ctx, req, 'deploy', file.id, { app: req.params.name!, path });
        res.status(201).json({ file });
      } catch (err) {
        next(err);
      }
    },
  );

  /** GET /v1/apps/:name/files — list deployed files. */
  router.get('/:name/files', auth, async (req, res, next) => {
    try {
      const { userId, isAdmin } = actor(req);
      await service.requireOwned(req.params.name!, userId, isAdmin);
      const files = await service.listFiles(req.params.name!);
      res.json({ files });
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/apps/:name/files?path=… — remove one file (60/min, audit). */
  router.delete('/:name/files', auth, fileLimiter, async (req, res, next) => {
    try {
      const { userId, isAdmin } = actor(req);
      const path = String(req.query.path ?? '');
      if (!path) throw ApiError.badRequest('Missing "path" query parameter');
      await service.removeFile(req.params.name!, userId, isAdmin, path);
      seam(ctx, req, 'remove_file', null, { app: req.params.name!, path });
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // ── Custom domain routes ────────────────────────────────────────────
  router.use(createCustomDomainRoutes(ctx));

  return router;
}
