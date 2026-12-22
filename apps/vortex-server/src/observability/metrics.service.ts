/**
 * Vortex Prometheus metrics — lightweight in-memory counters.
 * Mirrors Supabase's `pg_stat_*` observability with app-level signals.
 * Single instance, no external deps. `/v1/metrics` renders Prometheus text.
 */

type Labels = Record<string, string>;

class Counter {
  private counts = new Map<string, number>();
  inc(labels: Labels = {}, delta = 1) {
    const key = JSON.stringify(labels);
    this.counts.set(key, (this.counts.get(key) ?? 0) + delta);
  }
  entries(): Array<{ labels: Labels; value: number }> {
    return [...this.counts.entries()].map(([k, v]) => ({ labels: JSON.parse(k) as Labels, value: v }));
  }
  reset() { this.counts.clear(); }
}

class Gauge {
  private values = new Map<string, number>();
  set(v: number, labels: Labels = {}) { this.values.set(JSON.stringify(labels), v); }
  inc(labels: Labels = {}, delta = 1) { const k = JSON.stringify(labels); this.values.set(k, (this.values.get(k) ?? 0) + delta); }
  dec(labels: Labels = {}, delta = 1) { this.inc(labels, -delta); }
  entries(): Array<{ labels: Labels; value: number }> {
    return [...this.values.entries()].map(([k, v]) => ({ labels: JSON.parse(k) as Labels, value: v }));
  }
}

export const metrics = {
  buildInfo: new Gauge(),
  byoRequests: new Counter(),
  byoCircuitOpen: new Gauge(),
  cdcEvents: new Counter(),
  graphqlRequests: new Counter(),
  realtimeConnections: new Gauge(),
  anomalyEvents: new Counter(),
  searchRequests: new Counter(),
};

// Seed build info once
metrics.buildInfo.set(1, { version: '0.1.0', branch: 'arena/d54fc7f7-vortex' });

function formatLabels(labels: Labels): string {
  const parts = Object.entries(labels).map(([k, v]) => `${k}="${v.replace(/"/g, '\\"')}"`);
  return parts.length ? `{${parts.join(',')}}` : '';
}

export function renderPrometheus(): string {
  const lines: string[] = [];
  lines.push('# HELP vortex_build_info Build info');
  lines.push('# TYPE vortex_build_info gauge');
  for (const { labels, value } of metrics.buildInfo.entries()) {
    lines.push(`vortex_build_info${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_byo_webhook_requests_total BYO webhook requests');
  lines.push('# TYPE vortex_byo_webhook_requests_total counter');
  for (const { labels, value } of metrics.byoRequests.entries()) {
    lines.push(`vortex_byo_webhook_requests_total${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_byo_circuit_open Whether circuit is open per host');
  lines.push('# TYPE vortex_byo_circuit_open gauge');
  for (const { labels, value } of metrics.byoCircuitOpen.entries()) {
    lines.push(`vortex_byo_circuit_open${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_cdc_events_total CDC events replayed');
  lines.push('# TYPE vortex_cdc_events_total counter');
  for (const { labels, value } of metrics.cdcEvents.entries()) {
    lines.push(`vortex_cdc_events_total${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_graphql_requests_total GraphQL requests');
  lines.push('# TYPE vortex_graphql_requests_total counter');
  for (const { labels, value } of metrics.graphqlRequests.entries()) {
    lines.push(`vortex_graphql_requests_total${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_realtime_connections Active realtime connections');
  lines.push('# TYPE vortex_realtime_connections gauge');
  for (const { labels, value } of metrics.realtimeConnections.entries()) {
    lines.push(`vortex_realtime_connections${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_anomaly_events_total Anomaly events reported');
  lines.push('# TYPE vortex_anomaly_events_total counter');
  for (const { labels, value } of metrics.anomalyEvents.entries()) {
    lines.push(`vortex_anomaly_events_total${formatLabels(labels)} ${value}`);
  }
  lines.push('# HELP vortex_search_requests_total Search requests');
  lines.push('# TYPE vortex_search_requests_total counter');
  for (const { labels, value } of metrics.searchRequests.entries()) {
    lines.push(`vortex_search_requests_total${formatLabels(labels)} ${value}`);
  }
  return lines.join('\n') + '\n';
}
