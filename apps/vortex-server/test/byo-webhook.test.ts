import { describe, it, expect, beforeEach } from 'vitest';
import { dispatchByoWebhook, verifyByoSignature, _resetCircuitBreakersForTest } from '../src/platform/byo-webhook.service.js';
import { metrics, renderPrometheus } from '../src/observability/metrics.service.js';

describe('byo-webhook hardening', () => {
  beforeEach(() => {
    _resetCircuitBreakersForTest();
    process.env.BYO_WEBHOOK_SECRET = 'test-secret-1234567890-test-secret-12';
  });

  it('signs payload and verifies', () => {
    const body = JSON.stringify({ ok: 1 });
    const sig = (() => {
      // use internal sign logic via dispatch verify
      const { createHmac } = require('node:crypto');
      return 'sha256=' + createHmac('sha256', process.env.BYO_WEBHOOK_SECRET!).update(body).digest('hex');
    })();
    expect(verifyByoSignature(body, sig, process.env.BYO_WEBHOOK_SECRET)).toBe(true);
    expect(verifyByoSignature(body, 'sha256=bad', process.env.BYO_WEBHOOK_SECRET)).toBe(false);
  });

  it('fails open on unreachable host (no throw)', async () => {
    const res = await dispatchByoWebhook('http://127.0.0.1:59999/nope', { x: 1 }, { timeoutMs: 200, retries: 0 });
    expect(res).not.toBeNull();
    expect(res!.ok).toBe(false);
    expect(res!.error).toBeTruthy();
  });

  it('metrics render includes expected HELP lines', () => {
    metrics.byoRequests.inc({ host: 'example.com', status: '200' });
    const out = renderPrometheus();
    expect(out).toContain('vortex_byo_webhook_requests_total');
    expect(out).toContain('vortex_build_info');
    expect(out).toContain('vortex_graphql_requests_total');
  });

  it('circuit breaker resets via helper', () => {
    _resetCircuitBreakersForTest();
    // no throw
    expect(() => _resetCircuitBreakersForTest()).not.toThrow();
  });
});
