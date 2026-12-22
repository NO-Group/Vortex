import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { NotificationService } from './notification.service.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ApiError } from '../errors.js';
import type { TokenConfig } from '../auth/tokens.js';

const notifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many notification sends, try again later' },
});
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'notifications', resourceId: id, metadata: meta })).catch(() => {});
}

const deviceSchema = z.object({
  token: z.string().min(10),
  platform: z.enum(['web', 'ios', 'android']).optional(),
  pushService: z.enum(['fcm', 'apns', 'web_push']).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const notificationSchema = z.object({
  title: z.string().min(1).max(256),
  body: z.string().min(1),
  data: z.record(z.string(), z.unknown()).optional(),
  target: z.enum(['all', 'web', 'ios', 'android']).optional(),
});

/**
 * Notification routes.
 *
 * Public:
 *   GET /v1/notifications/vapid-key — get the VAPID public key for browser
 *                                    pushManager.subscribe()
 *
 * Authenticated:
 *   POST /v1/notifications/devices — register a device/push subscription
 *   GET  /v1/notifications/devices — list registered devices
 *   DELETE /v1/notifications/devices/:id — deactivate a device
 *   POST /v1/notifications — send a push notification
 *   GET  /v1/notifications — list your notifications
 *   GET  /v1/notifications/stats — notification stats
 *
 * Admin:
 *   POST /v1/notifications/broadcast — send to all users
 */
export function createNotificationRoutes(ctx: AppContext): Router {
  const router = Router();
  const service = new NotificationService(ctx.db, {
    fcmProjectId: ctx.env.fcmProjectId,
    fcmPrivateKey: ctx.env.fcmPrivateKey,
    apnsTeamId: ctx.env.apnsTeamId,
    apnsKeyId: ctx.env.apnsKeyId,
    apnsBundleId: ctx.env.apnsBundleId,
    apnsPrivateKey: ctx.env.apnsPrivateKey,
    apnsSandbox: ctx.env.apnsSandbox,
    vapidPublicKey: ctx.env.vapidPublicKey,
    vapidPrivateKey: ctx.env.vapidPrivateKey,
    vapidSubject: ctx.env.vapidSubject,
    publicAppUrl: ctx.env.publicAppUrl,
  });
  const auth = requireAuth(ctx.env.jwt as TokenConfig);

  function requireAdmin(role: string | undefined): void {
    if (role !== 'admin') throw ApiError.forbidden('Admin access required');
  }

  // ── Public: VAPID public key ───────────────────────────────────────────
  router.get('/vapid-key', (_req, res) => {
    const key = service.getVapidPublicKey();
    res.json({ publicKey: key });
  });

  // ── Device management ─────────────────────────────────────────────────
  router.post('/devices', auth, validateBody(deviceSchema), async (req, res, next) => {
    try {
      const result = await service.registerDevice({
        userId: req.auth!.sub,
        token: req.body.token,
        platform: req.body.platform,
        pushService: req.body.pushService,
        metadata: req.body.metadata,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/devices', auth, async (req, res, next) => {
    try {
      const devices = await service.listDevices(req.auth!.sub);
      res.json({ devices });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/devices/:id', auth, async (req, res, next) => {
    try {
      await service.deactivateDevice(req.auth!.sub, req.params.id!);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // ── Notifications ────────────────────────────────────────────────────
  router.post('/', auth, notifyLimiter, validateBody(notificationSchema), async (req, res, next) => {
    try {
      const result = await service.sendNotification({
        userId: req.auth!.sub,
        title: req.body.title,
        body: req.body.body,
        data: req.body.data,
        target: req.body.target,
      });
      seam(ctx, req, 'send', result.notification.id, { title: req.body.title, target: req.body.target });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/', auth, async (req, res, next) => {
    try {
      const limit = Number(req.query.limit) || 50;
      const notifications = await service.listNotifications(req.auth!.sub, limit);
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  router.get('/stats', auth, async (req, res, next) => {
    try {
      const stats = await service.notificationStats(req.auth!.sub);
      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  // ── Admin: broadcast ──────────────────────────────────────────────────
  router.post('/broadcast', auth, notifyLimiter, validateBody(notificationSchema), async (req, res, next) => {
    try {
      requireAdmin(req.auth!.role);
      const result = await service.sendNotification({
        title: req.body.title,
        body: req.body.body,
        data: req.body.data,
        target: req.body.target ?? 'all',
      });
      seam(ctx, req, 'broadcast', result.notification.id, { title: req.body.title, target: req.body.target ?? 'all' });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
