/**
 * Platform Seam — the single tight seam for every platform mutation.
 *
 * Every state-changing platform route emits through `emitPlatform(...)`.
 * That one call fans out to 4 subsystems so no feature is an island:
 *   1. Audit log   → vortex_audit_log (compliance / SecurityPage)
 *   2. Webhooks    → webhookService.deliver (external integrations)
 *   3. Realtime    → bus.emitTableChange → hub → /v1/realtime subscribers
 *   4. Analytics   → analytics.track (usage dashboards)
 *
 * Failures in any fanout are swallowed — the platform mutation must never
 * break because an ancillary system is down.
 */
import type { AppContext } from '../context.js';

export type PlatformAction =
  | 'create' | 'update' | 'delete' | 'restore'
  | 'enqueue' | 'requeue' | 'execute' | 'submit'
  | 'review' | 'join' | 'leave' | 'end'
  | 'request' | 'verify' | 'register' | 'rotate';

const RESOURCE_EVENT_PREFIX: Record<string, string> = {
  backups: 'backup',
  queue: 'queue',
  data_exports: 'data_export',
  docdb: 'docdb',
  abac: 'abac',
  procedures: 'procedure',
  ai_moderation: 'moderation',
  stream: 'stream',
  analytics: 'analytics',
  orgs: 'org',
  passkeys: 'passkey',
  phone: 'phone',
  quotas: 'quota',
  residency: 'residency',
  lifecycle: 'lifecycle',
  media: 'media',
  dist_cache: 'cache',
  cdn: 'cdn',
  typing: 'typing',
  jason: 'jason',
};

function eventName(resource: string, action: string): string {
  const prefix = RESOURCE_EVENT_PREFIX[resource] ?? resource;
  return `platform.${prefix}.${action}`;
}

export interface PlatformEmitOpts {
  ctx: AppContext;
  actorId: string;          // req.auth.sub — owner of the mutation
  role?: string;             // req.auth.role
  appId?: string | null;    // req.tenant?.id — tenant seam
  action: PlatformAction;   // mutation verb
  resource: string;         // logical resource e.g. 'backups', 'queue', 'docdb'
  resourceId?: string | null;
  metadata?: Record<string, unknown>;
  /** Extra webhook payload fields merged into the event body. */
  webhookPayload?: Record<string, unknown>;
}

export async function emitPlatform(opts: PlatformEmitOpts): Promise<void> {
  const { ctx, actorId, role, appId, action, resource, resourceId, metadata, webhookPayload } = opts;
  const event = eventName(resource, action);

  // 1. Audit — fire and forget
  try {
    const { createAuditService } = await import('../audit/audit.service.js');
    const audit = createAuditService(ctx.db);
    void audit.record({
      userId: actorId,
      role: role ?? 'user',
      action: event,
      resourceType: resource,
      resourceId: resourceId ?? null,
      metadata: metadata ?? webhookPayload ?? {},
    });
  } catch { /* never break the request */ }

  // 2. Webhooks — fire and forget (catches inside WebhookService anyway)
  try {
    const { WebhookService } = await import('../webhooks/webhook.service.js');
    const wh = new WebhookService(ctx.db, { publicAppUrl: ctx.env.publicAppUrl });
    void wh.deliver(event, {
      action,
      resource,
      resourceId: resourceId ?? null,
      actorId,
      appId: appId ?? null,
      ...(webhookPayload ?? metadata ?? {}),
    }, appId ?? null);
  } catch { /* never break */ }

  // 3. Realtime — push a table-change so subscribers on `table:platform_events` / room get it
  //    Also publish a namespaced event the hub can fan out to room:<resource>
  try {
    ctx.bus.emitTableChange({
      table: 'platform_events',
      action: action === 'delete' ? 'DELETE' : action === 'create' || action === 'enqueue' ? 'INSERT' : 'UPDATE',
      rows: [{ event, resource, resourceId, actorId, appId: appId ?? null, ts: new Date().toISOString(), ...(metadata ?? {}) }],
      actorId,
    });
  } catch { /* never break */ }

  // 4. Analytics — fire and forget
  try {
    void ctx.analytics.track('platform', event, actorId, { resource, resourceId, appId, ...metadata });
  } catch { /* never break */ }
}
