import type { HttpClient } from './http.js';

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
 * Anomaly client — `/v1/security/anomaly`.
 * ```ts
 * await vortex.anomaly.report({ type: 'api_abuse', severity: 3, metadata: { endpoint: '/api/v1/db/query' } });
 * const { events } = await vortex.anomaly.list({ status: 'open' });
 * const stats = await vortex.anomaly.stats();
 * ```
 */
export class Anomaly {
  constructor(private readonly http: HttpClient) {}

  async report(input: { type: AnomalyType; severity?: number; metadata?: Record<string, unknown>; userId?: string; ipAddress?: string }): Promise<AnomalyEvent> {
    return this.http.request<AnomalyEvent>('/v1/security/anomaly/report', { method: 'POST', body: input });
  }

  async list(filters?: { type?: AnomalyType; status?: AnomalyStatus; userId?: string; limit?: number }): Promise<{ events: AnomalyEvent[]; count: number }> {
    const params = new URLSearchParams();
    if (filters?.type) params.set('type', filters.type);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.userId) params.set('userId', filters.userId);
    if (filters?.limit) params.set('limit', String(filters.limit));
    const qs = params.toString() ? `?${params}` : '';
    return this.http.request(`/v1/security/anomaly${qs}`);
  }

  async get(id: string): Promise<AnomalyEvent> {
    return this.http.request(`/v1/security/anomaly/${id}`);
  }

  async updateStatus(id: string, status: AnomalyStatus): Promise<{ ok: boolean }> {
    return this.http.request(`/v1/security/anomaly/${id}`, { method: 'PATCH', body: { status } });
  }

  async stats(): Promise<{ total: number; open: number; byType: Record<string, number> }> {
    return this.http.request('/v1/security/anomaly/stats');
  }
}
