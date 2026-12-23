import type { Knex } from 'knex';

export type AnomalyType = 'login_burst' | 'api_abuse' | 'query_anomaly' | 'storage_abuse';
export type AnomalyStatus = 'open' | 'resolved' | 'dismissed';

export interface AnomalyEvent {
  id: string;
  user_id: string | null;
  ip_address: string | null;
  type: AnomalyType;
  severity: number;
  metadata: Record<string, unknown> | null;
  status: AnomalyStatus;
  created_at: string;
}

/**
 * AnomalyService — pattern-based suspicious activity detection.
 * Supabase parity: tracks login bursts, API abuse, query anomalies.
 * No ML — deterministic thresholds + time windows. Honest about being rule-based.
 */
export class AnomalyService {
  constructor(private readonly db: Knex) {}

  async report(input: {
    type: AnomalyType;
    userId?: string | null;
    ipAddress?: string | null;
    severity?: number;
    metadata?: Record<string, unknown>;
  }): Promise<AnomalyEvent> {
    const { metrics } = await import('../observability/metrics.service.js');
    metrics.anomalyEvents.inc({ type: input.type });
    const severity = Math.min(Math.max(input.severity ?? 2, 1), 5);
    const [row] = await this.db('anomaly_events')
      .insert({
        user_id: input.userId ?? null,
        ip_address: input.ipAddress ?? null,
        type: input.type,
        severity,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
        status: 'open',
      })
      .returning('*');
    return this.toEvent(row);
  }

  async list(filters?: { type?: AnomalyType; status?: AnomalyStatus; userId?: string; limit?: number }): Promise<AnomalyEvent[]> {
    const q = this.db('anomaly_events').orderBy('created_at', 'desc');
    if (filters?.type) q.where({ type: filters.type });
    if (filters?.status) q.where({ status: filters.status });
    if (filters?.userId) q.where({ user_id: filters.userId });
    q.limit(Math.min(filters?.limit ?? 50, 100));
    const rows = await q;
    return rows.map((r: any) => this.toEvent(r));
  }

  async get(id: string): Promise<AnomalyEvent | null> {
    const row = await this.db('anomaly_events').where({ id }).first();
    return row ? this.toEvent(row) : null;
  }

  async updateStatus(id: string, status: AnomalyStatus): Promise<number> {
    return this.db('anomaly_events').where({ id }).update({ status });
  }

  async stats(): Promise<{ total: number; open: number; byType: Record<string, number> }> {
    const total = await this.db('anomaly_events').count({ c: '*' }).first().then((r: any) => Number(r?.c ?? r?.count ?? 0));
    const open = await this.db('anomaly_events').where({ status: 'open' }).count({ c: '*' }).first().then((r: any) => Number(r?.c ?? r?.count ?? 0));
    const byTypeRows = await this.db('anomaly_events').select('type').count({ c: '*' }).groupBy('type');
    const byType: Record<string, number> = {};
    for (const row of byTypeRows as Array<{ type: string; c: string }>) byType[row.type] = Number(row.c);
    return { total, open, byType };
  }

  /** Check recent anomalies for a user/ip to detect burst patterns */
  async detectBurst(userId: string, ip?: string, windowMs = 10 * 60 * 1000, threshold = 5): Promise<{ burst: boolean; count: number }> {
    const since = new Date(Date.now() - windowMs);
    const q = this.db('anomaly_events').where('created_at', '>=', since as any).where(function() {
      this.where({ user_id: userId });
      if (ip) this.orWhere({ ip_address: ip });
    });
    const count = await q.count({ c: '*' }).first().then((r: any) => Number(r?.c ?? r?.count ?? 0));
    return { burst: count >= threshold, count };
  }

  private toEvent(row: any): AnomalyEvent {
    return {
      id: row.id,
      user_id: row.user_id,
      ip_address: row.ip_address,
      type: row.type,
      severity: row.severity,
      metadata: row.metadata ? (typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata) : null,
      status: row.status,
      created_at: row.created_at?.toISOString?.() ?? String(row.created_at),
    };
  }
}
