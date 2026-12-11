import { Router, raw } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { TokenConfig } from '../auth/tokens.js';
import { LocalStorageDriver } from './local.driver.js';
import { StorageRegistry } from './storage.service.js';
import { BucketService } from './buckets.service.js';
import { WebhookService } from '../webhooks/webhook.service.js';
import { createAuditService } from '../audit/audit.service.js';

let webhookService: WebhookService | null = null;
let auditService: ReturnType<typeof createAuditService> | null = null;

function getAuditService(ctx: AppContext) {
  if (!auditService) {
    auditService = createAuditService(ctx.db);
  }
  return auditService;
}

async function recordAudit(
  ctx: AppContext,
  userId: string,
  role: string,
  action: string,
  resourceType: string,
  resourceId: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await getAuditService(ctx).record({ userId, role, action, resourceType, resourceId, metadata });
  } catch {
    // Audit failures must never break the request
  }
}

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

const presignUploadSchema = z.object({
  key: z.string().min(1).max(1024),
  contentType: z.string().min(1).max(255).optional(),
  expiresIn: z.number().int().positive().max(3600).optional(),
});

const bucketSchema = z.object({
  name: z.string().min(2).max(32),
  public: z.boolean().optional(),
});

const presignDownloadSchema = z.object({
  key: z.string().min(1).max(1024),
  expiresIn: z.number().int().positive().max(3600).optional(),
});

const deleteSchema = z.object({
  key: z.string().min(1).max(1024),
});

export function createStorageRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const registry = new StorageRegistry(ctx.db);
  const bucketService = new BucketService(ctx.db);
  const driver = ctx.storage;

  /**
   * When PUBLIC_API_BASE=auto, presigned URLs are derived from the incoming
   * request's protocol + Host so they work behind any proxy or preview host.
   */
  const baseFor = (req: { protocol: string; get: (name: string) => string | undefined }): string | undefined => {
    if (ctx.env.storage.publicApiBase !== 'auto') return undefined;
    const host = req.get('x-forwarded-host') ?? req.get('host');
    if (!host) return undefined;
    const proto = req.get('x-forwarded-proto') ?? req.protocol;
    return `${proto}://${host}`;
  };

  /** POST /v1/storage/presign-upload — get a direct-upload URL. */
  router.post('/presign-upload', auth, validateBody(presignUploadSchema), async (req, res, next) => {
    try {
      await bucketService.assertKeyAllowed(req.body.key);
      const presigned = await driver.presignUpload(req.body, baseFor(req));
      res.json(presigned);
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/storage/presign-download — get a direct-download URL. */
  router.post('/presign-download', auth, validateBody(presignDownloadSchema), async (req, res, next) => {
    try {
      const key = req.body.key as string;
      // Verify ownership before presigning. If the object isn't in the
      // registry (meta is null), deny access — it could be an unregistered
      // object that any authenticated user could otherwise download by guessing.
      const meta = await registry.find(key);
      if (!meta) {
        if (req.auth!.role !== 'admin') {
          throw ApiError.forbidden('Object not found or access denied');
        }
      } else if (meta.ownerId && meta.ownerId !== req.auth!.sub && req.auth!.role !== 'admin') {
        throw ApiError.forbidden('You do not own this object');
      }
      const presigned = await driver.presignDownload(key, req.body.expiresIn ?? 900, baseFor(req));
      res.json(presigned);
    } catch (err) {
      next(err);
    }
  });

  /** Content types that can execute in a browser context — blocked on upload
   *  unless the bucket is explicitly configured as a "raw" bucket. */
  const DANGEROUS_CONTENT_TYPES = new Set([
    'text/html',
    'image/svg+xml',
    'application/javascript',
    'text/javascript',
    'application/x-javascript',
    'text/vbscript',
  ]);

  /** POST /v1/storage/upload — proxied upload (auth + owner registration). */
  router.post(
    '/upload',
    auth,
    raw({ type: '*/*', limit: '64mb' }),
    async (req, res, next) => {
      try {
        const key = String(req.query.key ?? '');
        if (!key) throw ApiError.badRequest('Missing "key" query parameter');
        await bucketService.assertKeyAllowed(key);
        const contentType = req.header('content-type') ?? 'application/octet-stream';

        // Block content types that can execute in a browser (stored XSS /
        // malicious script hosting). Admins bypass this check.
        if (req.auth!.role !== 'admin') {
          const baseType = (contentType.split(';')[0] ?? contentType).trim().toLowerCase();
          if (DANGEROUS_CONTENT_TYPES.has(baseType)) {
            throw ApiError.badRequest(
              `Content type "${baseType}" is not allowed for uploads. ` +
              'Use a data format like JSON, plain text, or binary.',
            );
          }
        }

        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        // req.body is guaranteed to be a Buffer after the raw() middleware
        // .jason interconnection — if caller sends x-vortex-jason: 1, encrypt server-side via ENCRYPTION_KEY
        let putBody: Buffer = body;
        let putContentType: string = contentType;
        if (req.header('x-vortex-jason') === '1') {
          try {
            const { JasonService } = await import('../platform/jason.service.js');
            const svc = new JasonService(ctx.db);
            const pw = req.header('x-vortex-jason-password') ?? undefined;
            const sealed = await svc.wrapForStorage(new Uint8Array(body), pw ? { password: pw } : {});
            putBody = Buffer.from(sealed);
            putContentType = 'application/x-jason';
          } catch (e) {
            // Fallback to plaintext if no ENCRYPTION_KEY / password — caller should set one
            throw ApiError.badRequest(`jason: ${(e as Error).message}`);
          }
        }

        const result = await driver.put({ key, body: putBody, contentType: putContentType });
        const meta = await registry.record({
          key: result.key,
          size: result.size,
          contentType: putContentType,
          ownerId: req.auth!.sub,
          appId: req.tenant?.id ?? null,
        });
        void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'storage.upload',
          'object', meta.key, { size: meta.size, contentType: meta.contentType });
        void deliverWebhook(ctx, 'storage.upload', {
          key: meta.key,
          size: meta.size,
          contentType: meta.contentType,
          ownerId: meta.ownerId,
        }, req.tenant?.id ?? null);
        res.status(201).json({ object: meta });
      } catch (err) {
        next(err);
      }
    },
  );

  /** GET /v1/storage/object?key= — proxied download of an owned object. */
  router.get('/object', auth, async (req, res, next) => {
    try {
      const key = String(req.query.key ?? '');
      if (!key) throw ApiError.badRequest('Missing "key" query parameter');
      await bucketService.assertKeyAllowed(key);

      const meta = await registry.find(key);
      if (meta && meta.ownerId && meta.ownerId !== req.auth!.sub && req.auth!.role !== 'admin') {
        throw ApiError.forbidden('You do not own this object');
      }

      const fetched = await driver.get(key);
      let body: Buffer | Uint8Array | string = fetched.body;
      let contentType = meta?.contentType ?? fetched.contentType;
      let size = fetched.size;
      // .jason interconnection — transparent decrypt if stored as application/x-jason and caller opts in
      if (contentType === 'application/x-jason' && req.query.decrypt === '1') {
        try {
          const { JasonService } = await import('../platform/jason.service.js');
          const svc = new JasonService(ctx.db);
          const pw = req.header('x-vortex-jason-password') ?? undefined;
          const raw = body instanceof Buffer ? body : Buffer.isBuffer(body) ? body as Buffer : Buffer.from(body as any);
          const plain = await svc.unwrapForStorage(new Uint8Array(raw), pw ? { password: pw } : {});
          body = Buffer.from(plain);
          contentType = 'application/octet-stream';
        } catch {
          // Return encrypted blob as-is with 400 hint if key missing
          res.setHeader('x-vortex-jason-error', 'decrypt failed — check ENCRYPTION_KEY or x-vortex-jason-password');
        }
      }
      res.setHeader('content-type', contentType);
      res.setHeader('content-length', String((body as any).length ?? size));
      res.send(body);
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/storage/list — objects owned by the caller. */
  router.get('/list', auth, async (req, res, next) => {
    try {
      const registry = new StorageRegistry(ctx.db);
      const objects = await registry.listForOwner(req.auth!.sub, 1000, req.tenant?.id ?? null);
      res.json({ objects });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/storage/stats — aggregate storage usage stats. */
  router.get('/stats', auth, async (req, res, next) => {
    try {
      const registry = new StorageRegistry(ctx.db);
      const objects = await registry.listForOwner(req.auth!.sub, 1000, req.tenant?.id ?? null);
      const totalSize = objects.reduce((sum, o) => sum + o.size, 0);
      const byBucket = objects.reduce<Record<string, { count: number; size: number }>>(
        (acc, o) => {
          const bucket = o.key.split('/')[0] || 'unknown';
          if (!acc[bucket]) acc[bucket] = { count: 0, size: 0 };
          acc[bucket].count++;
          acc[bucket].size += o.size;
          return acc;
        },
        {},
      );
      res.json({
        totalObjects: objects.length,
        totalSize,
        byBucket,
      });
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/storage/buckets — create a bucket namespace. */
  router.post('/buckets', auth, validateBody(bucketSchema), async (req, res, next) => {
    try {
      const bucket = await bucketService.create(
        req.body.name,
        req.body.public ?? false,
        req.auth!.sub,
      );
      res.status(201).json({ bucket });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/storage/buckets — list buckets. */
  router.get('/buckets', auth, async (_req, res, next) => {
    try {
      const buckets = await bucketService.list();
      res.json({ buckets });
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/storage/buckets/:name — remove a bucket and its objects. */
  router.delete('/buckets/:name', auth, async (req, res, next) => {
    try {
      const removedKeys = await bucketService.remove(
        req.params.name!,
        req.auth!.sub,
        req.auth!.role === 'admin',
      );
      for (const key of removedKeys) {
        await driver.delete(key).catch(() => undefined);
      }
      ctx.edgeCache.invalidatePrefix(`storage:public:${req.params.name}/`);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/storage/object — remove an owned object. */
  router.delete('/object', auth, validateBody(deleteSchema), async (req, res, next) => {
    try {
      const key = req.body.key as string;
      await bucketService.assertKeyAllowed(key);
      const meta = await registry.find(key);
      if (meta && meta.ownerId && meta.ownerId !== req.auth!.sub && req.auth!.role !== 'admin') {
        throw ApiError.forbidden('You do not own this object');
      }
      await driver.delete(key);
      await registry.remove(key);
      ctx.edgeCache.delete(`storage:public:${key}`);
      void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'storage.delete',
        'object', key, {});
      void deliverWebhook(ctx, 'storage.delete', {
        key,
        ownerId: meta?.ownerId ?? null,
      }, req.tenant?.id ?? null);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/storage/bulk-delete — delete multiple objects at once. */
  router.post('/bulk-delete', auth, validateBody(z.object({
    keys: z.array(z.string().min(1).max(1024)).min(1).max(100),
  })), async (req, res, next) => {
    try {
      const keys = req.body.keys as string[];
      const deleted: string[] = [];
      const failed: { key: string; error: string }[] = [];

      for (const key of keys) {
        try {
          await bucketService.assertKeyAllowed(key);
          const meta = await registry.find(key);
          if (!meta) {
            failed.push({ key, error: 'Object not found' });
            continue;
          }
          if (meta.ownerId && meta.ownerId !== req.auth!.sub && req.auth!.role !== 'admin') {
            failed.push({ key, error: 'You do not own this object' });
            continue;
          }
          await driver.delete(key);
          await registry.remove(key);
          ctx.edgeCache.delete(`storage:public:${key}`);
          void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'storage.delete',
            'object', key, {});
          void deliverWebhook(ctx, 'storage.delete', {
            key,
            ownerId: meta.ownerId ?? null,
          }, req.tenant?.id ?? null);
          deleted.push(key);
        } catch (err) {
          failed.push({ key, error: (err as Error).message });
        }
      }

      res.json({ deleted, failed });
    } catch (err) {
      next(err);
    }
  });

  // ── Local-driver presigned endpoints (HMAC token auth, no JWT) ────────────
  // Only mounted when the local driver is active; S3 presigns point at the
  // bucket directly and never touch the server.

  if (driver instanceof LocalStorageDriver) {
    /** PUT /v1/storage/local/upload?token= — presigned local upload. */
    router.put(
      '/local/upload',
      raw({ type: '*/*', limit: '64mb' }),
      async (req, res, next) => {
        try {
          const token = String(req.query.token ?? '');
          const payload = driver.verifySigned(token);
          if (payload.op !== 'put') throw ApiError.forbidden('Token is not an upload token');

          const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
          const result = await driver.put({
            key: payload.key,
            body,
            contentType: payload.contentType ?? req.header('content-type') ?? 'application/octet-stream',
          });
          await registry.record({
            key: result.key,
            size: result.size,
            contentType: result.contentType,
            ownerId: null,
          });
          res.status(201).json({ key: result.key, size: result.size });
        } catch (err) {
          next(err);
        }
      },
    );

    /** GET /v1/storage/local/object?token= — presigned local download. */
    router.get('/local/object', async (req, res, next) => {
      try {
        const token = String(req.query.token ?? '');
        const payload = driver.verifySigned(token);
        if (payload.op !== 'get') throw ApiError.forbidden('Token is not a download token');

        const object = await driver.get(payload.key);
        res.setHeader('content-type', object.contentType);
        res.setHeader('content-length', String(object.size));
        res.send(object.body);
      } catch (err) {
        next(err);
      }
    });
  }

  return router;
}
