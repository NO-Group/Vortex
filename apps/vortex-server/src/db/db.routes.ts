import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { requireAuthWithApiKeys } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { RbacService } from './rbac.js';
import { QueryService } from './query.service.js';
import { WebhookService } from '../webhooks/webhook.service.js';
import { createAuditService } from '../audit/audit.service.js';
import { ApiError } from '../errors.js';
import type { TokenConfig } from '../auth/tokens.js';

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

/** Deliver a webhook event (fire-and-forget, errors are logged). */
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

const filterSchema = z.object({
  column: z.string().min(1),
  op: z
    .enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is', 'contains'])
    .optional(),
  value: z.unknown(),
});

const orderSchema = z.object({
  column: z.string().min(1),
  direction: z.enum(['asc', 'desc']).optional(),
});

const includeSchema = z.object({
  table: z.string().min(1),
  localKey: z.string().min(1),
  foreignKey: z.string().min(1),
  as: z.string().min(1),
  select: z.array(z.string().min(1)).optional(),
});

const querySchema = z.object({
  select: z.array(z.string().min(1)).optional(),
  filters: z.array(filterSchema).optional(),
  or: z.array(z.array(filterSchema)).optional(),
  orderBy: z.array(orderSchema).optional(),
  limit: z.number().int().positive().max(500).optional(),
  offset: z.number().int().min(0).optional(),
  include: z.array(includeSchema).max(8).optional(),
  countTotal: z.boolean().optional(),
  /** Return the planner's cost + plan summary alongside the rows. */
  explain: z.boolean().optional(),
});

const insertSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
});

const upsertSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
  conflictKeys: z.array(z.string().min(1)).min(1),
  patch: z.record(z.string(), z.unknown()).optional(),
});

const updateSchema = z.object({
  patch: z.record(z.string(), z.unknown()),
  filters: z.array(filterSchema).min(1),
});

const deleteSchema = z.object({
  filters: z.array(filterSchema).min(1),
});

const createTableSchema = z.object({
  columns: z.array(z.object({
    name: z.string().min(1).max(63),
    type: z.enum(['text', 'jsonb', 'integer', 'boolean', 'timestamptz']),
    required: z.boolean().optional(),
  })).min(1).max(30),
});

export function createDbRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuthWithApiKeys(ctx.db, ctx.env.jwt as TokenConfig);

  // v0.7: queries run through compiled row policies and, when a cost ceiling
  // is configured, are EXPLAINed before they're allowed to execute.
  const service = new QueryService(ctx.db, new RbacService(ctx.db), ctx.bus, {
    policies: ctx.policies,
    governor: ctx.governor,
    cdcEnabled: ctx.env.realtime.cdcEnabled,
  });

  const actorOf = (req: {
    auth?: { sub: string; role: string; email?: string; meta?: Record<string, unknown> };
    tenant?: { id: string };
  }) => ({
    userId: req.auth!.sub,
    role: req.auth!.role,
    email: req.auth!.email ?? null,
    meta: req.auth!.meta ?? {},
    appId: req.tenant?.id ?? null,
  });

  /** POST /v1/db/:table/query — run a dynamic SELECT. */
  router.post('/:table/query', auth, validateBody(querySchema), async (req, res, next) => {
    try {
      const result = await service.select(actorOf(req), req.params.table!, req.body);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/db/:table — insert rows. */
  router.post('/:table', auth, validateBody(insertSchema), async (req, res, next) => {
    try {
      const result = await service.insert(actorOf(req), req.params.table!, req.body.rows);
      void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'database.insert',
        'table', req.params.table!, { count: result.count });
      void deliverWebhook(ctx, 'database.insert', {
        table: req.params.table,
        rows: result.rows,
        count: result.count,
      }, req.tenant?.id ?? null);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/db/:table/upsert — insert or update on conflict. */
  router.post('/:table/upsert', auth, validateBody(upsertSchema), async (req, res, next) => {
    try {
      const result = await service.upsert(
        actorOf(req),
        req.params.table!,
        req.body.rows,
        req.body.conflictKeys,
        req.body.patch,
      );
      void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'database.upsert',
        'table', req.params.table!, { count: result.count });
      void deliverWebhook(ctx, 'database.upsert', {
        table: req.params.table,
        rows: result.rows,
        count: result.count,
      }, req.tenant?.id ?? null);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  /** PATCH /v1/db/:table — update rows matching filters. */
  router.patch('/:table', auth, validateBody(updateSchema), async (req, res, next) => {
    try {
      const result = await service.update(
        actorOf(req),
        req.params.table!,
        req.body.patch,
        req.body.filters,
      );
      void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'database.update',
        'table', req.params.table!, { count: result.count });
      void deliverWebhook(ctx, 'database.update', {
        table: req.params.table,
        rows: result.rows,
        count: result.count,
        patch: req.body.patch,
      }, req.tenant?.id ?? null);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** DELETE /v1/db/:table — delete rows matching filters. */
  router.delete('/:table', auth, validateBody(deleteSchema), async (req, res, next) => {
    try {
      const result = await service.delete(actorOf(req), req.params.table!, req.body.filters);
      void recordAudit(ctx, req.auth!.sub, req.auth!.role, 'database.delete',
        'table', req.params.table!, { count: result.count });
      void deliverWebhook(ctx, 'database.delete', {
        table: req.params.table,
        count: result.count,
      }, req.tenant?.id ?? null);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/db/tables — list non-system table names (for policy UIs). */
  router.get('/tables', auth, async (_req, res, next) => {
    try {
      const rows = await ctx.db<{ table_name: string }>('information_schema.tables')
        .select('table_name')
        .whereRaw("table_schema = 'public' AND table_type = 'BASE TABLE'")
        .whereNotIn('table_name', [
          'users',
          'table_permissions',
          'storage_objects',
          'apps',
          'app_files',
          'auth_tokens',
          'buckets',
          'functions',
          'vortex_policies',
          'vortex_query_log',
        ])
        .orderBy('table_name');

      res.json({ tables: rows.map((r) => r.table_name) });
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/db/:table/create — create a table with a custom schema. */
  router.post('/:table/create', auth, validateBody(createTableSchema), async (req, res, next) => {
    try {
      const table = req.params.table!;
      if (!/^[a-z_][a-z0-9_]*$/i.test(table)) {
        throw ApiError.badRequest('Table name must be a valid identifier');
      }

      // Build the column definitions.
      const colDefs = [
        'id uuid primary key default gen_random_uuid()',
        'owner_id uuid',
        'created_at timestamptz default now()',
        'updated_at timestamptz default now()',
      ];

      // Validate column names to prevent SQL injection through identifier injection.
      const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

      for (const col of req.body.columns) {
        if (!IDENTIFIER_RE.test(col.name)) {
          throw ApiError.badRequest(`Invalid column name: "${col.name}"`);
        }
        const type = col.type === 'jsonb' ? 'jsonb'
          : col.type === 'integer' ? 'integer'
          : col.type === 'boolean' ? 'boolean'
          : col.type === 'timestamptz' ? 'timestamptz'
          : 'text';
        const nullable = col.required ? 'not null' : 'default null';
        colDefs.push(`${col.name} ${type} ${nullable}`);
      }

      const sql = `CREATE TABLE IF NOT EXISTS "${table}" (\n  ${colDefs.join(',\n  ')}\n)`;
      await ctx.db.raw(sql);

      // Create an index on owner_id for efficient owner-scoped queries.
      await ctx.db.raw(`CREATE INDEX IF NOT EXISTS "idx_${table}_owner" ON "${table}" (owner_id)`);

      res.status(201).json({ table, columns: req.body.columns, created: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Materialized views ───────────────────────────────────────────────
  const createViewSchema = z.object({ name: z.string().min(2).max(63).regex(/^[a-z_][a-z0-9_]*$/i), query: z.string().min(10).max(8000) });
  router.get('/materialized-views', auth, async (_req, res, next) => {
    try {
      const rows = await ctx.db.raw<{rows: Array<{matviewname: string, definition: string}>}>(`SELECT matviewname, definition FROM pg_matviews WHERE schemaname='public' ORDER BY matviewname`);
      res.json({ views: rows.rows });
    } catch (err) { next(err); }
  });
  router.post('/materialized-views', auth, validateBody(createViewSchema), async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw ApiError.forbidden('Admin only');
      const name = req.body.name.toLowerCase();
      const viewName = `mv_${name}`;
      // Only allow SELECT queries — prevent DDL injection via query
      const q = req.body.query.trim();
      if (!/^select\s/i.test(q) || /;\s*(drop|delete|insert|update|create|alter)\s/i.test(q)) throw ApiError.badRequest('Query must be a single SELECT (no semicolon + DDL/DML)');
      await ctx.db.raw(`CREATE MATERIALIZED VIEW IF NOT EXISTS "${viewName}" AS ${q}`);
      await ctx.db.raw(`CREATE UNIQUE INDEX IF NOT EXISTS "${viewName}_pk" ON "${viewName}" (id)`);
      res.status(201).json({ view: viewName });
    } catch (err) { next(err); }
  });
  router.post('/materialized-views/:name/refresh', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw ApiError.forbidden('Admin only');
      const name = req.params.name!.toLowerCase();
      if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw ApiError.badRequest('Invalid view name');
      await ctx.db.raw(`REFRESH MATERIALIZED VIEW CONCURRENTLY "${name}"`);
      res.json({ refreshed: name });
    } catch (err) { next(err); }
  });
  router.delete('/materialized-views/:name', auth, async (req, res, next) => {
    try {
      if (req.auth!.role !== 'admin') throw ApiError.forbidden('Admin only');
      await ctx.db.raw(`DROP MATERIALIZED VIEW IF EXISTS "${req.params.name!}"`);
      res.status(204).end();
    } catch (err) { next(err); }
  });

  // FK cascade visualizer
  router.get('/foreign-keys', auth, async (_req, res, next) => {
    try {
      const rows = await ctx.db.raw<{rows: Array<{table: string, column: string, foreign_table: string, foreign_column: string, delete_rule: string}>}>(`
        SELECT tc.table_name as table, kcu.column_name as column, ccu.table_name as foreign_table, ccu.column_name as foreign_column, rc.delete_rule
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.table_schema=kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name=tc.constraint_name
        JOIN information_schema.referential_constraints rc ON rc.constraint_name=tc.constraint_name
        WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema='public'`);
      res.json({ foreignKeys: rows.rows });
    } catch (err) { next(err); }
  });

  /** GET /v1/db/:table/schema — get column definitions for a table. */
  router.get('/:table/schema', auth, async (req, res, next) => {
    try {
      const table = req.params.table!;
      const rows = await ctx.db.raw<{
        rows: Array<{
          column_name: string;
          data_type: string;
          is_nullable: string;
          column_default: string | null;
        }>;
      }>(
        `SELECT column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
         ORDER BY ordinal_position`,
        [table],
      );

      const columns = rows.rows.map((r) => ({
        name: r.column_name,
        type: r.data_type,
        nullable: r.is_nullable === 'YES',
        defaultValue: r.column_default,
      }));

      res.json({ table, columns });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
