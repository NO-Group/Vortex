import { Router } from 'express';
import type { AppContext } from '../context.js';
import { requireAuth } from '../middleware/auth.js';
import { SecurityScoreService } from './security-score.service.js';
import { EncryptionService } from './encryption.service.js';
import type { TokenConfig } from '../auth/tokens.js';

/**
 * `/v1/security` — security posture scoring and encryption info.
 */
export function createSecurityRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);
  const scorer = new SecurityScoreService(ctx.db);
  const encryption = new EncryptionService(ctx.env.jwt.secret);

  /** GET /v1/security/score — get security score for the current user. */
  router.get('/score', auth, async (req, res, next) => {
    try {
      const score = await scorer.calculate(req.auth!.sub);
      // Record the score
      void scorer.record(req.auth!.sub, score);
      res.json(score);
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/security/history — get historical security scores. */
  router.get('/history', auth, async (req, res, next) => {
    try {
      const history = await scorer.getHistory(req.auth!.sub, 30);
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/security/encryption — get encryption at rest info. */
  router.get('/encryption', async (_req, res) => {
    res.json({
      algorithm: encryption.getAlgorithm(),
      keyVersion: encryption.getKeyVersion(),
      atRest: true,
      fields: ['api_keys.secret', 'webhooks.signing_secret', 'functions.source'],
    });
  });

  /** POST /v1/security/encryption/rotate — rotate encryption key version (admin, logs audit). */
  router.post('/encryption/rotate', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw new (await import('../errors.js')).ApiError(403, 'forbidden', 'Admin only');
      const result = encryption.rotateKeyVersion();
      // Auditable journal — caller should also update ENCRYPTION_KEY env externally
      try { await ctx.db('encryption_key_rotations').insert({ from_version: String(parseInt(result.version)-1), to_version: result.version, actor_id: req.auth!.sub }); } catch {}
      res.json({ keyVersion: result.version, rotatedAt: new Date().toISOString(), note: 'Update ENCRYPTION_KEY env to new value; use POST /v1/security/encryption/reencrypt with oldKey to migrate existing rows' });
    } catch (err) { next(err); }
  });

  /** POST /v1/security/encryption/reencrypt — re-encrypt payloads from old key (admin). */
  router.post('/encryption/reencrypt', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw new (await import('../errors.js')).ApiError(403, 'forbidden', 'Admin only');
      const { oldKey, table, column } = req.body ?? {};
      if (!oldKey || !table || !column) throw new (await import('../errors.js')).ApiError(400, 'bad_request', 'oldKey, table, column required');
      const rows: any[] = await ctx.db(table).select('id', column).whereNotNull(column);
      let reencrypted = 0;
      for (const r of rows) {
        try {
          const val = r[column] as string;
          if (!val || !encryption.isEncrypted(val)) continue;
          const nextVal = encryption.reencryptPayload(val, oldKey);
          await ctx.db(table).where({ id: r.id }).update({ [column]: nextVal });
          reencrypted++;
        } catch {}
      }
      try { await ctx.db('encryption_key_rotations').insert({ from_version: 'reencrypt', to_version: encryption.getKeyVersion(), actor_id: req.auth!.sub, reencrypted: true }); } catch {}
      res.json({ reencrypted, table, column });
    } catch (err) { next(err); }
  });

  return router;
}
