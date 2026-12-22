import express, { raw, type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AppContext } from './context.js';
import { createApiRouter } from './routes/index.js';
import { createPublicAppRoutes } from './apps/public.routes.js';
import { createPublicStorageRoutes } from './storage/public.routes.js';
import { createPublicFunctionRoutes } from './functions/functions.routes.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { securityHeaders } from './middleware/security-headers.js';
import { createAppResolverMiddleware, createTenantOwnershipGuard } from './tenant/app-resolver.middleware.js';
import { createMetricsRoutes } from './observability/metrics.routes.js';

/** Build the express application (factored out for testability). */
export function createApp(ctx: AppContext): Express {
  const app = express();

  app.disable('x-powered-by');
  // Behind Cloudflare → Caddy. Trust exactly 2 proxy hops:
  // Cloudflare (hop 1) → Caddy (hop 2) → Engine.
  // This prevents X-Forwarded-For spoofing by direct clients.
  app.set('trust proxy', 2);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  app.use(securityHeaders());
  app.use(compression());
  app.use(
    cors({
      // In production, CORS_ORIGINS must be explicitly set to your domain.
      // If unset or set to '*', deny all cross-origin requests (fail closed).
      origin: (origin, callback) => {
        const allowed = ctx.env.corsOrigins;
        if (!allowed || allowed === '*') {
          // No explicit CORS configuration — deny all cross-origin requests.
          // Same-origin requests (no Origin header) are still allowed by Express.
          return callback(null, origin === undefined);
        }
        // allowed is string[] here
        if (origin && allowed.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
    }),
  );

  // Rate limiting — protects auth, DB, and storage endpoints.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // 100 requests per IP per window
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limit_exceeded', message: 'Too many requests. Try again later.' },
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 300, // 300 requests per IP per minute
    standardHeaders: true,
    legacyHeaders: false,
  });
  const uploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 200, // 200 uploads per IP per hour
    standardHeaders: true,
    legacyHeaders: false,
  });
  // Public storage reads (especially image transforms with sharp) are
  // CPU-intensive — rate limit to prevent resource exhaustion.
  const publicStorageLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 60, // 60 public storage requests per IP per minute
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limit_exceeded', message: 'Too many storage requests. Try again later.' },
  });
  // Platform mutations (backups, queue, ai, etc.) — DB-filling surface.
  const platformLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limit_exceeded', message: 'Platform rate limit exceeded. Try again shortly.' },
  });
  // JASON decryption is CPU-bound (Argon2id) — throttle brute-force guessing.
  const jasonLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'rate_limit_exceeded', message: 'JASON decrypt rate limit exceeded. Try again shortly.' },
  });

  // Raw body capture for storage/app uploads MUST run before the JSON parser
  // so binary/JSON file payloads land intact instead of being re-serialized.
  app.use('/v1/storage/upload', uploadLimiter, raw({ type: () => true, limit: '64mb' }));
  app.use('/v1/storage/local/upload', uploadLimiter, raw({ type: () => true, limit: '64mb' }));
  app.use('/v1/apps/:name/files', uploadLimiter, raw({ type: () => true, limit: '64mb' }));

  app.use(express.json({ limit: '10mb' }));

  // Liveness probe (unauthenticated, load-balancer friendly).
  // Enhanced with DB ping + CDC + BYO + GraphQL status for Supabase parity.
  // Returns 503 only if DB is unreachable — other subsystems are degraded, not fatal.
  app.get('/healthz', async (_req, res) => {
    let dbOk = true;
    try { await ctx.db.raw('select 1 as ok'); } catch { dbOk = false; }
    const byo = {
      aiModeration: Boolean(process.env.AI_MODERATION_WEBHOOK),
      rtmp: Boolean(process.env.STREAM_RTMP_WEBHOOK),
      hls: Boolean(process.env.STREAM_HLS_WORKER_URL),
      graphqlFederated: Boolean(process.env.GRAPHQL_FEDERATION_URL),
    };
    const cdc = {
      enabled: ctx.env.realtime.cdcEnabled,
      // PgCdcService exposes seenCount for diagnostics via metrics
    };
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'degraded',
      engine: 'vortex',
      version: '0.1.0',
      checks: {
        db: dbOk ? 'ok' : 'fail',
        cdc: cdc.enabled ? 'enabled' : 'disabled',
        byo,
      },
      realtime: {
        connections: ctx.hub.connectionCount,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Serve the Vortex Notes showcase app for one-click deploy from the console.
  // Path is hardcoded and validated against containment to prevent directory
  // traversal if this handler is ever parameterized in the future.
  app.get('/api/showcase/index.html', async (_req, res) => {
    try {
      const showcaseDir = path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../../vortex-showcase/public',
      );
      const targetFile = path.join(showcaseDir, 'index.html');
      // Validate the resolved path is within the showcase directory
      const resolved = path.resolve(targetFile);
      if (!resolved.startsWith(showcaseDir + path.sep)) {
        res.status(403).type('text').send('Forbidden');
        return;
      }
      const html = await import('node:fs/promises').then((fs) =>
        fs.readFile(resolved, 'utf-8'),
      );
      res.type('text/html').send(html);
    } catch {
      res.status(404).type('text').send('Showcase app not found');
    }
  });

  // Request ID — propagated to responses and available for error logging / IR.
  app.use((req, _res, next) => {
    const existing = req.header('x-request-id');
    const id = existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing) ? existing : randomUUID();
    (req as unknown as Record<string, string>).requestId = id;
    _res.setHeader('x-request-id', id);
    next();
  });

  // Stricter limiter for auth endpoints - brute force protection
  app.use('/v1/auth', authLimiter);
  // Platform + JASON — rate-limit DB-filling / CPU-bound endpoints before they hit route handlers
  app.use('/v1/platform', platformLimiter);
  app.use('/v1/jason', jasonLimiter);
  // Multi-tenant app resolver — extracts app context from X-App-ID header,
  // custom domain, or subdomain. Runs before routes so req.tenant is set.
  app.use(createAppResolverMiddleware(ctx.tenant));
  // Enforce owner-only X-App-ID after auth is available (req.auth populated by downstream requireAuth)
  // This runs as middleware inside the /v1 router after authentication - we also add guard here for pre-auth downgrade
  app.use(createTenantOwnershipGuard());
  // Prometheus metrics — unauthenticated for scrapers (as Supabase exposes)
  app.use('/v1', createMetricsRoutes());

  // Rate-limited API surface
  app.use('/v1', apiLimiter, createApiRouter(ctx));

  // Public static hosting for deployed apps: GET /apps/<name>/*
  app.use('/apps', createPublicAppRoutes(ctx));

  // Public function invocation: ALL /functions/<name>
  app.use('/functions', createPublicFunctionRoutes(ctx));

  // Anonymous reads for public buckets: /v1/storage/public/<bucket>/*
  // Rate-limited — image transforms invoke sharp (CPU-intensive).
  // (mounted via the api router would require auth middleware context — kept
  // here as its own family for a clean public surface.)
  app.use('/v1/storage/public', publicStorageLimiter, createPublicStorageRoutes(ctx));

  // ── The console: single-process deploys serve the built dashboard ──────
  // (dev keeps using Vite; SERVE_CONSOLE=false disables this entirely.)
  if (ctx.env.serveConsole) {
    const consoleDir = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../vortex-dashboard/dist',
    );
    const indexHtml = path.join(consoleDir, 'index.html');
    if (existsSync(indexHtml)) {
      app.use(express.static(consoleDir, { index: false, maxAge: '1h' }));
      const RESERVED = /^\/(v1|apps|functions|healthz)(\/|$)/;
      app.get('*', (req, res, next) => {
        if (RESERVED.test(req.path)) return next();
        res.sendFile(indexHtml);
      });
    } else {
      // eslint-disable-next-line no-console
      console.warn(`[vortex] dashboard dist not found at ${indexHtml} — API-only mode`);
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
