import { createHmac } from 'node:crypto';
import { metrics } from '../observability/metrics.service.js';

/**
 * BYO Webhook dispatcher — hardened external hook caller.
 *
 * Used by AI moderation, streaming, and future BYO integrations.
 * Provides:
 * - HMAC-SHA256 signature (X-Vortex-Signature: sha256=<hex>)
 * - 5s timeout + 2 retries with backoff
 * - Circuit-breaker (fail after 3 consecutive failures, 30s cooldown)
 * - Fail-open: never throws to caller; logs and returns null on failure
 * - Audit-friendly: returns structured result with latency
 */

export interface ByoWebhookOptions {
  /** Signing secret — defaults to JWT_SECRET or BYO_WEBHOOK_SECRET */
  secret?: string;
  /** Timeout per attempt in ms (default 5000) */
  timeoutMs?: number;
  /** Retries on network/5xx (default 2) */
  retries?: number;
  /** Max body size to parse as JSON (default 64kb) */
  maxBodyBytes?: number;
}

export interface ByoWebhookResult<T = unknown> {
  ok: boolean;
  status?: number;
  data?: T;
  latencyMs: number;
  attempts: number;
  error?: string;
}

// Simple in-memory circuit breaker per URL host
const circuitBreakers = new Map<string, { failures: number; openUntil: number }>();

function getBreakerKey(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

function isCircuitOpen(url: string): boolean {
  const key = getBreakerKey(url);
  const entry = circuitBreakers.get(key);
  if (!entry) return false;
  if (Date.now() >= entry.openUntil) {
    circuitBreakers.delete(key);
    return false;
  }
  return entry.failures >= 3;
}

function recordFailure(url: string): void {
  const key = getBreakerKey(url);
  const entry = circuitBreakers.get(key) ?? { failures: 0, openUntil: 0 };
  entry.failures += 1;
  if (entry.failures >= 3) {
    entry.openUntil = Date.now() + 30_000; // 30s cooldown
    console.warn(`[byo-webhook] circuit open for ${key} (3 failures, 30s cooldown)`);
  }
  circuitBreakers.set(key, entry);
}

function recordSuccess(url: string): void {
  circuitBreakers.delete(getBreakerKey(url));
}

function getSecret(): string | undefined {
  return process.env.BYO_WEBHOOK_SECRET ?? process.env.VORTEX_JWT_SECRET ?? process.env.JWT_SECRET;
}

function signBody(body: string, secret: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Dispatch a signed JSON POST to a BYO webhook.
 * Always POST, always JSON, always signed if secret is available.
 * Returns result without throwing (fail-open).
 */
export async function dispatchByoWebhook<T = unknown>(
  url: string,
  payload: unknown,
  opts: ByoWebhookOptions = {},
): Promise<ByoWebhookResult<T> | null> {
  if (!url) return null;
  if (isCircuitOpen(url)) {
    console.warn(`[byo-webhook] circuit open, skipping ${getBreakerKey(url)}`);
    metrics.byoCircuitOpen.set(1, { host: getBreakerKey(url) });
    return { ok: false, latencyMs: 0, attempts: 0, error: 'circuit-open' };
  }

  const secret = opts.secret ?? getSecret();
  const timeoutMs = opts.timeoutMs ?? 5000;
  const retries = opts.retries ?? 2;
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret) {
    headers['x-vortex-signature'] = signBody(body, secret);
  }
  headers['x-vortex-timestamp'] = String(Math.floor(Date.now() / 1000));

  const start = Date.now();
  let lastError = '';
  let lastStatus: number | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers,
        body,
      }, timeoutMs);
      lastStatus = res.status;
      const latencyMs = Date.now() - start;
      if (res.ok) {
        // Try parse JSON, allow empty
        let data: T | undefined;
        const text = await res.text();
        if (text) {
          try { data = JSON.parse(text) as T; } catch { data = text as unknown as T; }
        }
        recordSuccess(url);
        metrics.byoRequests.inc({ host: getBreakerKey(url), status: String(res.status) });
        metrics.byoCircuitOpen.set(0, { host: getBreakerKey(url) });
        return { ok: true, status: res.status, data, latencyMs, attempts: attempt + 1 };
      }
      // 4xx: do not retry
      if (res.status >= 400 && res.status < 500) {
        const text = await res.text().catch(() => '');
        lastError = `http-${res.status}:${text.slice(0, 200)}`;
        break;
      }
      // 5xx: retry
      lastError = `http-${res.status}`;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }
    } catch (e) {
      lastError = (e as Error).message.slice(0, 200);
      if (lastError.includes('aborted') || lastError.includes('AbortError')) lastError = 'timeout';
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }
    }
  }

  recordFailure(url);
  metrics.byoRequests.inc({ host: getBreakerKey(url), status: lastStatus ? String(lastStatus) : 'error' });
  metrics.byoCircuitOpen.set(1, { host: getBreakerKey(url) });
  return {
    ok: false,
    status: lastStatus,
    latencyMs: Date.now() - start,
    attempts: retries + 1,
    error: lastError || 'unknown',
  };
}

/** Verify an incoming BYO webhook signature (for webhook receivers, not dispatch). */
export function verifyByoSignature(rawBody: string, signature: string, secret?: string): boolean {
  const sec = secret ?? getSecret();
  if (!sec) return false;
  const expected = signBody(rawBody, sec);
  // Constant-time compare
  if (signature.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < signature.length; i++) mismatch |= signature.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0;
}

// For tests — reset circuit breakers
export function _resetCircuitBreakersForTest(): void {
  circuitBreakers.clear();
}
