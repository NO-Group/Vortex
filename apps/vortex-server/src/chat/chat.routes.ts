import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ChatService } from './chat.service.js';
import type { TokenConfig } from '../auth/tokens.js';

export function createChatRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);
  const service = new ChatService(ctx.db);

  // Strict rate limits for E2E relay — per IP
  const keyLimiter = rateLimit({
    windowMs: 60_000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'rate_limit_exceeded', message: 'Too many key requests' } },
  });
  const msgLimiter = rateLimit({
    windowMs: 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'rate_limit_exceeded', message: 'Too many message requests' } },
  });

  /**
   * POST /v1/chat/keys
   * Publish caller's identity public key + batch of one-time prekeys.
   * Body: { identityKey: { publicKey, fingerprint }, prekeys: string[] }
   * Auth required. Server stores only PUBLIC material.
   */
  const publishKeysSchema = z.object({
    identityKey: z.object({
      publicKey: z.string().min(20).max(5000),
      fingerprint: z.string().min(8).max(200),
    }),
    prekeys: z.array(z.string().min(20).max(5000)).min(1).max(200),
  });

  router.post('/keys', auth, keyLimiter, validateBody(publishKeysSchema), async (req, res, next) => {
    try {
      const userId = req.auth!.sub;
      // Never log keys — only metadata
      await service.publishKeys(userId, req.body.identityKey, req.body.prekeys);
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /v1/chat/keys/:userId
   * Fetch prekey bundle for a user (identity key + one unused prekey).
   * Marks that prekey as used atomically.
   */
  router.get('/keys/:userId', auth, keyLimiter, async (req, res, next) => {
    try {
      const bundle = await service.getPrekeyBundle(req.params.userId!);
      res.json({
        identityKey: bundle.identityKey,
        prekey: bundle.prekey, // may be null if exhausted — caller must handle
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /v1/chat/messages
   * Relay an opaque ciphertext blob.
   * Body: { recipientId, ciphertext, nonce?, ephemeralPubkey? }
   * Server validates metadata only, never inspects plaintext.
   */
  const sendSchema = z.object({
    recipientId: z.string().uuid(),
    ciphertext: z.string().min(16).max(80_000),
    nonce: z.string().min(10).max(5000).optional(),
    ephemeralPubkey: z.string().min(20).max(5000).optional(),
  });

  router.post('/messages', auth, msgLimiter, validateBody(sendSchema), async (req, res, next) => {
    try {
      const senderId = req.auth!.sub;
      const { recipientId, ciphertext, nonce, ephemeralPubkey } = req.body;
      const msg = await service.sendMessage(senderId, recipientId, ciphertext, {
        nonce,
        ephemeralPubkey,
      });
      // Return only routing metadata, echoing minimal confirmation
      res.status(201).json({
        id: msg.id,
        senderId: msg.sender_id,
        recipientId: msg.recipient_id,
        createdAt: msg.created_at,
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /v1/chat/messages
   * List pending ciphertexts addressed to the caller.
   */
  router.get('/messages', auth, msgLimiter, async (req, res, next) => {
    try {
      const userId = req.auth!.sub;
      const messages = await service.getPendingMessages(userId);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /v1/chat/messages/:id/ack
   * Acknowledge + delete a message. Only the recipient can ack.
   */
  router.post('/messages/:id/ack', auth, msgLimiter, async (req, res, next) => {
    try {
      const userId = req.auth!.sub;
      await service.ackMessage(userId, req.params.id!);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
