import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from './tokens.js';
import { ByokOAuthService } from './byok-oauth.service.js';

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many OAuth attempts (30/15m)' } });
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'byok_oauth', resourceId: id, metadata: meta })).catch(() => {});
}

const byokUpsertSchema = z.object({
  name: z.string().min(1).max(32).regex(/^[a-z0-9_-]+$/),
  clientId: z.string().min(1).max(512),
  clientSecret: z.string().min(1).max(2048),
  scopes: z.string().max(512).optional(),
  extra: z.record(z.string(), z.unknown()).optional(),
  enabled: z.boolean().optional(),
  displayName: z.string().min(1).max(64).optional(),
  discoveryUrl: z.string().url().max(1024).optional(),
  authUrl: z.string().url().max(1024).optional(),
  tokenUrl: z.string().url().max(1024).optional(),
  userinfoUrl: z.string().url().max(1024).optional(),
});

export function createByokOAuthRoutes(ctx: AppContext): Router {
  const router = Router();
  const service = new ByokOAuthService(ctx.db, ctx.env.jwt as TokenConfig, { publicAppUrl: ctx.env.publicAppUrl });
  const auth = requireAuth(ctx.env.jwt as TokenConfig);

  // ── Public: list enabled BYOK providers (for login UI) ─────────────────
  router.get('/providers', async (_req, res, next) => {
    try {
      const providers = await service.listPublicProviders();
      res.json({ providers });
    } catch (err) { next(err); }
  });

  // ── Public: start OAuth flow ──────────────────────────────────────────
  router.get('/oauth/:provider/start', limiter, async (req, res, next) => {
    try {
      const providerName = req.params.provider!;
      const state = randomUUID();
      const redirectUri = service.redirectUri(providerName);
      const url = await service.getAuthorizeUrl(providerName, redirectUri, state);
      // Optionally store state in cookie for CSRF check (omitted for MVP, state passed through)
      res.redirect(302, url);
    } catch (err) { next(err); }
  });

  // ── Public: callback ──────────────────────────────────────────────────
  router.get('/oauth/:provider/callback', limiter, async (req, res, next) => {
    try {
      const providerName = req.params.provider!;
      const code = String(req.query.code ?? '');
      if (!code) throw ApiError.badRequest('Missing code');
      const redirectUri = service.redirectUri(providerName);
      const result = await service.handleCallback(providerName, code, redirectUri);

      // Secure redirect handling — allowlist against console URL / publicAppUrl origin only
      const redirect = String(req.query.redirect ?? '');
      if (redirect) {
        try {
          const target = new URL(redirect, ctx.env.publicAppUrl);
          const allowedOrigins = [new URL(ctx.env.publicAppUrl).origin];
          if (allowedOrigins.includes(target.origin)) {
            const sep = target.search ? '&' : '?';
            res.redirect(302, `${target.origin}${target.pathname}${target.search}${sep}vortex_token=${encodeURIComponent(result.session.token)}`);
            return;
          }
        } catch { /* fall through to JSON */ }
      }
      res.json(result);
    } catch (err) { next(err); }
  });

  // ── Authenticated: my BYOK provider configs (masked secrets) ─────────
  router.get('/my/providers', auth, async (req, res, next) => {
    try {
      const providers = await service.listMyProviders(req.auth!.sub);
      res.json({ providers: providers.map((p) => ({ ...p, clientSecret: p.clientSecret ? '••••••' : '' })) });
    } catch (err) { next(err); }
  });

  router.post('/my/providers', auth, limiter, validateBody(byokUpsertSchema), async (req, res, next) => {
    try {
      const provider = await service.upsertMyProvider(req.auth!.sub, req.body);
      seam(ctx, req, 'upsert', provider.id, { provider: provider.name });
      res.status(201).json({ provider: { ...provider, clientSecret: '••••••' } });
    } catch (err) { next(err); }
  });

  router.delete('/my/providers/:name', auth, async (req, res, next) => {
    try {
      await service.removeMyProvider(req.auth!.sub, req.params.name!);
      seam(ctx, req, 'delete', req.params.name!, {});
      res.status(204).end();
    } catch (err) { next(err); }
  });

  // ── Authenticated: linked accounts ───────────────────────────────────
  router.get('/accounts', auth, async (req, res, next) => {
    try {
      const accounts = await service.listAccounts(req.auth!.sub);
      res.json({ accounts });
    } catch (err) { next(err); }
  });

  router.delete('/accounts/:provider', auth, async (req, res, next) => {
    try {
      await service.unlinkAccount(req.auth!.sub, req.params.provider!);
      res.status(204).end();
    } catch (err) { next(err); }
  });

  return router;
}
