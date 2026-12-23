import type { Knex } from 'knex';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../errors.js';
import { randomUUID } from 'node:crypto';
import { createFirewalledFetch } from '../functions/egress-firewall.js';

interface WebhookRow {
  id: string;
  user_id: string;
  url: string;
  events: string;
  secret: string;
  active: boolean;
  success_count: number;
  failure_count: number;
  last_delivered_at: Date | string | null;
  created_at: Date | string;
}

interface WebhookLogRow {
  id: string;
  webhook_id: string;
  event: string;
  payload: Record<string, unknown> | null;
  status: string;
  http_status: number | null;
  error: string | null;
  created_at: Date | string;
}

export interface WebhookServiceOptions {
  /** Base URL for the webhook delivery (used in event payloads). */
  publicAppUrl?: string;
}

export class WebhookService {
  constructor(
    private readonly db: Knex,
    private readonly options: WebhookServiceOptions = {},
  ) {}

  /** Validate webhook URL — block SSRF to private/internal hosts. */
  private validateUrl(url: string): void {
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw ApiError.badRequest('Invalid webhook URL'); }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw ApiError.badRequest('Webhook URL must use http or https');
    }
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost') || host === 'metadata.google.internal' || host === '169.254.169.254') {
      throw ApiError.badRequest('Webhook URL must not target private/internal hosts');
    }
    // Block literal private IPs quickly; DNS-rebinding is checked at delivery time via firewall
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
      const parts = host.split('.').map(Number);
      const a = parts[0] ?? 0, b = parts[1] ?? 0;
      if (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)) {
        throw ApiError.badRequest(`Webhook URL resolves to blocked private IP ${host}`);
      }
    }
  }

  /** Create a new webhook endpoint. */
  async createWebhook(
    userId: string,
    input: { url: string; events: string[] },
  ): Promise<WebhookRow> {
    this.validateUrl(input.url);
    const secret = randomUUID();
    const [row] = await this.db<WebhookRow>('vortex_webhooks')
      .insert({
        user_id: userId,
        url: input.url,
        events: input.events.join(','),
        secret,
        active: true,
      })
      .returning('*');
    if (!row) throw ApiError.notFound('Webhook creation failed');
    return row;
  }

  /** List webhooks for a user. */
  async listWebhooks(userId: string): Promise<WebhookRow[]> {
    return this.db<WebhookRow>('vortex_webhooks')
      .where({ user_id: userId })
      .orderBy('created_at', 'desc');
  }

  /** Update a webhook (url, events, active status). */
  async updateWebhook(
    webhookId: string,
    patch: { url?: string; events?: string[]; active?: boolean },
  ): Promise<WebhookRow> {
    if (patch.url !== undefined) this.validateUrl(patch.url);
    const updates: Record<string, unknown> = {};
    if (patch.url !== undefined) updates.url = patch.url;
    if (patch.events !== undefined) updates.events = patch.events.join(',');
    if (patch.active !== undefined) updates.active = patch.active;
    if (!Object.keys(updates).length) {
      throw ApiError.badRequest('Nothing to update');
    }
    const [row] = await this.db<WebhookRow>('vortex_webhooks')
      .where({ id: webhookId })
      .update(updates)
      .returning('*');
    if (!row) throw ApiError.notFound('Webhook not found');
    return row;
  }

  /** Delete a webhook. */
  async deleteWebhook(webhookId: string): Promise<void> {
    const deleted = await this.db('vortex_webhooks').where({ id: webhookId }).del();
    if (!deleted) throw ApiError.notFound('Webhook not found');
  }

  /** Regenerate the signing secret for a webhook. */
  async regenerateSecret(webhookId: string): Promise<{ secret: string }> {
    const secret = randomUUID();
    await this.db('vortex_webhooks').where({ id: webhookId }).update({ secret });
    return { secret };
  }

  /** List delivery log entries for a webhook. */
  async listLog(webhookId: string, limit = 50): Promise<WebhookLogRow[]> {
    return this.db<WebhookLogRow>('vortex_webhook_log')
      .where({ webhook_id: webhookId })
      .orderBy('created_at', 'desc')
      .limit(limit);
  }

  /**
   * Deliver an event to all matching webhooks.
   * When an appId is provided, only webhooks owned by that app's users
   * (or globally active webhooks with app_id = null) receive the event.
   * This prevents cross-tenant event leakage.
   */
  async deliver(
    event: string,
    payload: Record<string, unknown>,
    appId?: string | null,
  ): Promise<void> {
    const eventType = event.split('.')[0]; // e.g. 'database' from 'database.insert'

    let webhooks: WebhookRow[];
    if (appId) {
      // Scope to the app: webhooks owned by this app's users, plus global
      // webhooks that aren't bound to a specific app.
      webhooks = await this.db<WebhookRow>('vortex_webhooks')
        .where({ active: true })
        .where((q) => {
          q.where('app_id', appId).orWhereNull('app_id');
        })
        .select('*');
    } else {
      webhooks = await this.db<WebhookRow>('vortex_webhooks')
        .where({ active: true })
        .select('*');
    }

    for (const webhook of webhooks) {
      const subscribed = webhook.events.split(',').some((e) => {
        return e === event || e === eventType || e === '*';
      });
      if (!subscribed) continue;

      await this.deliverToWebhook(webhook, event, payload);
    }
  }

  /** Deliver a single event to a single webhook with HMAC signature (hardened 2026-12-23 4/13). */
  private async deliverToWebhook(
    webhook: WebhookRow,
    event: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const timestamp = new Date().toISOString();
    const body = JSON.stringify({ event, data: payload, timestamp });
    // Sign timestamp.payload to match verifySignature — prevents replay without timestamp
    const signedPayload = `${timestamp}.${body}`;
    const signature = createHmac('sha256', webhook.secret).update(signedPayload).digest('hex');

    const firewalledFetch = createFirewalledFetch(globalThis.fetch);
    const doFetch = async (): Promise<Response> => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5_000);
      try {
        return await firewalledFetch(webhook.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-vortex-signature': signature,
            'x-vortex-timestamp': timestamp,
            'x-vortex-event': event,
          },
          body,
          signal: ctrl.signal,
        } as never);
      } finally { clearTimeout(t); }
    };

    try {
      let res: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          res = await doFetch();
          if (res.status >= 500 && attempt < 2) {
            await new Promise(r => setTimeout(r, 200 * (attempt + 1)));
            continue;
          }
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 2) {
            await new Promise(r => setTimeout(r, 200 * (attempt + 1)));
            continue;
          }
          break;
        }
      }
      if (!res && lastErr) throw lastErr;
      if (!res) throw new Error('Webhook delivery failed: no response');

      const success = res.ok;
      await this.db('vortex_webhook_log').insert({
        webhook_id: webhook.id,
        event,
        payload,
        status: success ? 'delivered' : 'failed',
        http_status: res.status,
        error: success ? null : `HTTP ${res.status}`,
      });
      await this.db('vortex_webhooks')
        .where({ id: webhook.id })
        .increment(success ? 'success_count' : 'failure_count', 1)
        .update({ last_delivered_at: new Date() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      await this.db('vortex_webhook_log').insert({
        webhook_id: webhook.id,
        event,
        payload,
        status: 'failed',
        http_status: null,
        error: message,
      });
      await this.db('vortex_webhooks')
        .where({ id: webhook.id })
        .increment('failure_count', 1);
    }
  }

  /**
   * Verify an incoming webhook request signature.
   */
  verifySignature(
    secret: string,
    payload: string,
    headers: Record<string, string | undefined>,
  ): boolean {
    const timestamp = headers['x-vortex-timestamp'];
    const signature = headers['x-vortex-signature'];
    if (!timestamp || !signature) return false;

    const signedPayload = `${timestamp}.${payload}`;
    const expectedSignature = createHmac('sha256', secret).update(signedPayload).digest('hex');

    const signatureBuf = Buffer.from(signature, 'hex');
    const expectedBuf = Buffer.from(expectedSignature, 'hex');
    if (signatureBuf.length !== expectedBuf.length) return false;

    return timingSafeEqual(signatureBuf, expectedBuf);
  }

  /** Get the signing secret for a webhook. */
  async getSigningSecret(webhookId: string): Promise<{ secret: string }> {
    const [row] = await this.db<WebhookRow>('vortex_webhooks').where({ id: webhookId }).select('secret');
    if (!row) throw ApiError.notFound('Webhook not found');
    return { secret: row.secret };
  }
}
