import { Router } from 'express';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import type { TokenConfig } from '../auth/tokens.js';
import { ApiError } from '../errors.js';

const TABLE_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/**
 * CDC admin routes — Supabase parity for enabling realtime per table.
 *
 * POST /v1/realtime/cdc/:table/enable  — admin only, idempotent
 * POST /v1/realtime/cdc/:table/disable
 * GET  /v1/realtime/cdc                — list enabled tables
 *
 * Without CDC_ENABLED=true, these are no-ops (app-layer fan-out still works).
 * With CDC, they install the DB trigger so direct `psql` writes propagate.
 */
export function createCdcRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);

  router.get('/cdc', auth, async (_req, res, next) => {
    try {
      const rows = await ctx.db('vortex_cdc_tables').select('*').orderBy('table_name');
      res.json({ cdcEnabled: ctx.env.realtime.cdcEnabled, tables: rows });
    } catch (err) {
      // table may not exist before migration
      if ((err as { message?: string })?.message?.includes('vortex_cdc_tables')) {
        return res.json({ cdcEnabled: ctx.env.realtime.cdcEnabled, tables: [] });
      }
      next(err);
    }
  });

  router.post('/cdc/:table/enable', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw ApiError.forbidden('Admin only');
      const table = req.params.table!;
      if (!TABLE_RE.test(table)) throw ApiError.badRequest(`Invalid table name: "${table}"`);
      if (!ctx.env.realtime.cdcEnabled) {
        return res.json({ enabled: false, warning: 'CDC_ENABLED is off — enable in env to get DB-level realtime' });
      }
      await ctx.db.raw('SELECT vortex_enable_cdc(?)', [table]);
      await ctx.db('vortex_cdc_tables').insert({ table_name: table, enabled: true }).onConflict('table_name').merge({ enabled: true, updated_at: ctx.db.fn.now() });
      res.json({ enabled: true, table });
    } catch (err) {
      next(err);
    }
  });

  router.post('/cdc/:table/disable', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw ApiError.forbidden('Admin only');
      const table = req.params.table!;
      if (!TABLE_RE.test(table)) throw ApiError.badRequest(`Invalid table name: "${table}"`);
      await ctx.db.raw('SELECT vortex_disable_cdc(?)', [table]).catch(() => {});
      await ctx.db('vortex_cdc_tables').where({ table_name: table }).update({ enabled: false, updated_at: ctx.db.fn.now() });
      res.json({ enabled: false, table });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
