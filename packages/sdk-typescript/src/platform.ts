import { HttpClient } from './http.js';
import type {
  CapabilitySummary,
  PlatformCapability,
  PlatformRecord,
} from './types.js';

/**
 * Platform — the capability layer (`/v1/platform`).
 *
 * Everything a full app needs beyond auth/db/storage/realtime:
 * phone OTP, passkeys, orgs, ABAC, document DB, stored procedures,
 * backups, job queues, idempotency, search ranking, extended
 * notifications, AI moderation/tags, streaming, analytics, quotas,
 * data export, residency, lifecycle, media jobs, distributed cache,
 * CDN, typing indicators, and distributed tracing.
 *
 * ```ts
 * const org = await vortex.platform.orgs.create({ name: 'Acme' });
 * await vortex.platform.queue.enqueue({ type: 'send-email', payload: { to } });
 * const caps = await vortex.platform.capabilities.list();
 * ```
 *
 * All routes require a valid token (except phone OTP request/verify,
 * which are public for the signup flow).
 */

function qs(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

// ── Capabilities ───────────────────────────────────────────────────────

class Capabilities {
  constructor(private readonly http: HttpClient) {}

  async list(category?: string): Promise<PlatformCapability[]> {
    const { capabilities } = await this.http.request<{ capabilities: PlatformCapability[] }>(
      `/v1/platform/capabilities${qs({ category })}`,
    );
    return capabilities;
  }

  async summary(): Promise<CapabilitySummary> {
    return this.http.request<CapabilitySummary>('/v1/platform/capabilities/summary');
  }

  /** Register or update a capability (admin only). */
  async upsert(input: {
    id: string;
    category: string;
    name: string;
    status: 'available' | 'beta' | 'planned' | 'experimental';
    version?: string;
    metadata?: Record<string, unknown>;
  }): Promise<PlatformCapability> {
    return this.http.request<PlatformCapability>('/v1/platform/capabilities', {
      method: 'POST',
      body: input,
    });
  }
}

// ── Phone OTP ──────────────────────────────────────────────────────────

class PhoneAuth {
  constructor(private readonly http: HttpClient) {}

  /** Request a one-time code for a phone number (public — signup flow). */
  async requestOtp(phone: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/phone/request-otp', {
      method: 'POST',
      body: { phone },
    });
  }

  /** Verify a one-time code (public — signup flow). */
  async verifyOtp(phone: string, code: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/phone/verify-otp', {
      method: 'POST',
      body: { phone, code },
    });
  }

  async listOtps(): Promise<PlatformRecord[]> {
    const { otps } = await this.http.request<{ otps: PlatformRecord[] }>(
      '/v1/platform/phone/otps',
    );
    return otps;
  }
}

// ── Passkeys ───────────────────────────────────────────────────────────

class Passkeys {
  constructor(private readonly http: HttpClient) {}

  async registrationChallenge(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/passkeys/register/challenge', {
      method: 'POST',
    });
  }

  async authChallenge(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/passkeys/auth/challenge', {
      method: 'POST',
    });
  }

  async register(input: {
    publicKey: Record<string, unknown>;
    credentialId: string;
    transports?: string[];
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/passkeys/register', {
      method: 'POST',
      body: input,
    });
  }

  async verify(input: {
    credentialId: string;
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/passkeys/verify', {
      method: 'POST',
      body: input,
    });
  }

  async list(): Promise<PlatformRecord[]> {
    const { passkeys } = await this.http.request<{ passkeys: PlatformRecord[] }>(
      '/v1/platform/passkeys',
    );
    return passkeys;
  }

  async delete(id: string): Promise<void> {
    await this.http.request(`/v1/platform/passkeys/${id}`, { method: 'DELETE' });
  }
}

// ── Organizations ──────────────────────────────────────────────────────

class Orgs {
  constructor(private readonly http: HttpClient) {}

  async create(input: { name: string; slug?: string }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/orgs', {
      method: 'POST',
      body: input,
    });
  }

  async list(): Promise<PlatformRecord[]> {
    const { orgs } = await this.http.request<{ orgs: PlatformRecord[] }>('/v1/platform/orgs');
    return orgs;
  }

  async get(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/orgs/${id}`);
  }

  async listMembers(id: string): Promise<PlatformRecord[]> {
    const { members } = await this.http.request<{ members: PlatformRecord[] }>(
      `/v1/platform/orgs/${id}/members`,
    );
    return members;
  }

  async addMember(id: string, input: { userId: string; role: 'admin' | 'member' | 'viewer' }): Promise<void> {
    await this.http.request(`/v1/platform/orgs/${id}/members`, {
      method: 'POST',
      body: input,
    });
  }

  async updateMemberRole(id: string, userId: string, role: string): Promise<PlatformRecord> {
    const { updated } = await this.http.request<{ updated: PlatformRecord }>(
      `/v1/platform/orgs/${id}/members/${userId}`,
      { method: 'PATCH', body: { role } },
    );
    return updated;
  }

  async removeMember(id: string, userId: string): Promise<PlatformRecord> {
    const { removed } = await this.http.request<{ removed: PlatformRecord }>(
      `/v1/platform/orgs/${id}/members/${userId}`,
      { method: 'DELETE' },
    );
    return removed;
  }
}

// ── ABAC ───────────────────────────────────────────────────────────────

class Abac {
  constructor(private readonly http: HttpClient) {}

  async create(input: {
    name: string;
    table_name: string;
    action: string;
    attributes: Record<string, unknown>;
    condition: Record<string, unknown>;
    effect: 'allow' | 'deny';
    priority?: number;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/abac/policies', {
      method: 'POST',
      body: input,
    });
  }

  async list(table?: string): Promise<PlatformRecord[]> {
    const { policies } = await this.http.request<{ policies: PlatformRecord[] }>(
      `/v1/platform/abac/policies${qs({ table })}`,
    );
    return policies;
  }

  async update(id: string, patch: Record<string, unknown>): Promise<PlatformRecord> {
    const { updated } = await this.http.request<{ updated: PlatformRecord }>(
      `/v1/platform/abac/policies/${id}`,
      { method: 'PATCH', body: patch },
    );
    return updated;
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/abac/policies/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }

  async evaluate(input: {
    table: string;
    action: string;
    subject: Record<string, unknown>;
    resource: Record<string, unknown>;
  }): Promise<PlatformRecord> {
    const { decision } = await this.http.request<{ decision: PlatformRecord }>(
      '/v1/platform/abac/evaluate',
      { method: 'POST', body: input },
    );
    return decision;
  }
}

// ── Document DB ────────────────────────────────────────────────────────

class DocDb {
  constructor(private readonly http: HttpClient) {}

  async createCollection(input: {
    name: string;
    schema?: Record<string, unknown>;
    indexed?: boolean;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/docdb/collections', {
      method: 'POST',
      body: input,
    });
  }

  async listCollections(): Promise<PlatformRecord[]> {
    const { collections } = await this.http.request<{ collections: PlatformRecord[] }>(
      '/v1/platform/docdb/collections',
    );
    return collections;
  }

  async deleteCollection(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/docdb/collections/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }

  async insert(id: string, data: Record<string, unknown>): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/docdb/collections/${id}/documents`, {
      method: 'POST',
      body: { data },
    });
  }

  async query(id: string, opts?: { limit?: number; offset?: number }): Promise<PlatformRecord[]> {
    const { documents } = await this.http.request<{ documents: PlatformRecord[] }>(
      `/v1/platform/docdb/collections/${id}/documents${qs({ limit: opts?.limit, offset: opts?.offset })}`,
    );
    return documents;
  }

  async findById(id: string, docId: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/docdb/collections/${id}/documents/${docId}`);
  }

  async update(id: string, docId: string, patch: Record<string, unknown>): Promise<PlatformRecord> {
    const { updated } = await this.http.request<{ updated: PlatformRecord }>(
      `/v1/platform/docdb/collections/${id}/documents/${docId}`,
      { method: 'PATCH', body: patch },
    );
    return updated;
  }

  async delete(id: string, docId: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/docdb/collections/${id}/documents/${docId}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Stored procedures ──────────────────────────────────────────────────

class Procedures {
  constructor(private readonly http: HttpClient) {}

  async create(input: {
    name: string;
    body: string;
    language?: string;
    parameters?: Array<{ name: string; type: string; mode?: string }>;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/procedures', {
      method: 'POST',
      body: input,
    });
  }

  async list(): Promise<PlatformRecord[]> {
    const { procedures } = await this.http.request<{ procedures: PlatformRecord[] }>(
      '/v1/platform/procedures',
    );
    return procedures;
  }

  async execute(name: string, args: unknown[] = []): Promise<unknown> {
    const { result } = await this.http.request<{ result: unknown }>(
      `/v1/platform/procedures/${name}/execute`,
      { method: 'POST', body: { args } },
    );
    return result;
  }

  async delete(name: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/procedures/${name}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Backups ────────────────────────────────────────────────────────────

class Backups {
  constructor(private readonly http: HttpClient) {}

  async create(input: { name: string; type?: 'full' | 'incremental' | 'logical'; retentionDays?: number; schedule?: string }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/backups', {
      method: 'POST',
      body: input,
    });
  }

  async list(limit?: number): Promise<PlatformRecord[]> {
    const { backups } = await this.http.request<{ backups: PlatformRecord[] }>(
      `/v1/platform/backups${qs({ limit: limit ? String(limit) : undefined })}`,
    );
    return backups;
  }

  async get(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/backups/${id}`);
  }

  async verify(id: string): Promise<{ ok: boolean; reason?: string; checksum?: string; size?: number }> {
    return this.http.request(`/v1/platform/backups/${id}/verify`, { method: 'POST' });
  }

  async restore(id: string, opts?: { force?: boolean }): Promise<void> {
    await this.http.request(`/v1/platform/backups/${id}/restore${qs({ force: opts?.force ? 'true' : undefined })}`, { method: 'POST' });
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/backups/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }

  async prune(): Promise<{ pruned: number }> {
    return this.http.request('/v1/platform/backups/prune', { method: 'POST' });
  }
}

class Branching {
  constructor(private readonly http: HttpClient) {}

  async create(input: { name: string; sourceBranch?: string; sourceBackupId?: string; expiresInDays?: number }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/branches', { method: 'POST', body: input });
  }

  async list(): Promise<PlatformRecord[]> {
    const { branches } = await this.http.request<{ branches: PlatformRecord[] }>('/v1/platform/branches');
    return branches;
  }

  async get(name: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/branches/${name}`);
  }

  async remove(name: string): Promise<void> {
    await this.http.request(`/v1/platform/branches/${name}`, { method: 'DELETE' });
  }

  async timeline(limit?: number): Promise<PlatformRecord[]> {
    const { timeline } = await this.http.request<{ timeline: PlatformRecord[] }>(`/v1/platform/pitr/timeline${qs({ limit: limit ? String(limit) : undefined })}`);
    return timeline;
  }
}

// ── Job queue ──────────────────────────────────────────────────────────

class Queue {
  constructor(private readonly http: HttpClient) {}

  async enqueue(input: {
    type: string;
    payload: Record<string, unknown>;
    queue?: string;
    priority?: number;
    maxAttempts?: number;
    runAfter?: string;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/queue/jobs', {
      method: 'POST',
      body: input,
    });
  }

  async list(opts?: { queue?: string; status?: string }): Promise<PlatformRecord[]> {
    const { jobs } = await this.http.request<{ jobs: PlatformRecord[] }>(
      `/v1/platform/queue/jobs${qs({ queue: opts?.queue, status: opts?.status })}`,
    );
    return jobs;
  }

  async stats(queue?: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/queue/stats${qs({ queue })}`);
  }

  async listDlq(): Promise<PlatformRecord[]> {
    const { deadLetters } = await this.http.request<{ deadLetters: PlatformRecord[] }>(
      '/v1/platform/queue/dlq',
    );
    return deadLetters;
  }

  async requeueDlq(id: string): Promise<void> {
    await this.http.request(`/v1/platform/queue/dlq/${id}/requeue`, { method: 'POST' });
  }
}

// ── Idempotency ────────────────────────────────────────────────────────

class Idempotency {
  constructor(private readonly http: HttpClient) {}

  async list(): Promise<PlatformRecord[]> {
    const { keys } = await this.http.request<{ keys: PlatformRecord[] }>(
      '/v1/platform/idempotency',
    );
    return keys;
  }
}

// ── Search ranking ─────────────────────────────────────────────────────

class SearchRank {
  constructor(private readonly http: HttpClient) {}

  async upsertRanking(input: { index: string; field: string; weight: number; boost?: number }): Promise<void> {
    await this.http.request('/v1/platform/search/ranking', {
      method: 'POST',
      body: input,
    });
  }

  async listRankings(index?: string): Promise<PlatformRecord[]> {
    const { rankings } = await this.http.request<{ rankings: PlatformRecord[] }>(
      `/v1/platform/search/ranking${qs({ index })}`,
    );
    return rankings;
  }

  async trending(index = 'default'): Promise<PlatformRecord[]> {
    const { trending } = await this.http.request<{ trending: PlatformRecord[] }>(
      `/v1/platform/search/trending${qs({ index })}`,
    );
    return trending;
  }
}

// ── Extended notifications ─────────────────────────────────────────────

class NotificationsExt {
  constructor(private readonly http: HttpClient) {}

  async setPreference(input: {
    channel: 'in_app' | 'push' | 'email' | 'sms' | 'webhook';
    eventType: string;
    enabled: boolean;
  }): Promise<void> {
    await this.http.request('/v1/platform/notifications/preferences', {
      method: 'POST',
      body: input,
    });
  }

  async listPreferences(channel?: string): Promise<PlatformRecord[]> {
    const { preferences } = await this.http.request<{ preferences: PlatformRecord[] }>(
      `/v1/platform/notifications/preferences${qs({ channel })}`,
    );
    return preferences;
  }

  async enqueue(input: {
    eventType: string;
    payload: Record<string, unknown>;
    priority?: number;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/notifications/enqueue', {
      method: 'POST',
      body: input,
    });
  }

  async list(status?: string): Promise<PlatformRecord[]> {
    const { notifications } = await this.http.request<{ notifications: PlatformRecord[] }>(
      `/v1/platform/notifications/queue${qs({ status })}`,
    );
    return notifications;
  }
}

// ── AI ─────────────────────────────────────────────────────────────────

class Ai {
  constructor(private readonly http: HttpClient) {}

  async submitModeration(input: { contentType: string; contentId: string; content: string }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/ai/moderation/submit', {
      method: 'POST',
      body: input,
    });
  }

  async listModeration(status?: string): Promise<PlatformRecord[]> {
    const { items } = await this.http.request<{ items: PlatformRecord[] }>(
      `/v1/platform/ai/moderation${qs({ status })}`,
    );
    return items;
  }

  async reviewModeration(id: string, input: { verdict: 'approved' | 'flagged' | 'rejected'; reason?: string }): Promise<PlatformRecord> {
    const { updated } = await this.http.request<{ updated: PlatformRecord }>(
      `/v1/platform/ai/moderation/${id}/review`,
      { method: 'POST', body: input },
    );
    return updated;
  }

  async tag(input: { contentType: string; contentId: string; tags: string[] }): Promise<void> {
    await this.http.request('/v1/platform/ai/tags', {
      method: 'POST',
      body: input,
    });
  }

  async getTags(contentType: string, contentId: string): Promise<PlatformRecord[]> {
    const { tags } = await this.http.request<{ tags: PlatformRecord[] }>(
      `/v1/platform/ai/tags${qs({ contentType, contentId })}`,
    );
    return tags;
  }

  async recordInteraction(input: {
    contentType: string;
    contentId: string;
    interaction: 'view' | 'like' | 'share' | 'comment';
  }): Promise<void> {
    await this.http.request('/v1/platform/ai/interactions', {
      method: 'POST',
      body: input,
    });
  }

  async recommendations(contentType?: string): Promise<PlatformRecord[]> {
    const { recommendations } = await this.http.request<{ recommendations: PlatformRecord[] }>(
      `/v1/platform/ai/recommendations${qs({ contentType })}`,
    );
    return recommendations;
  }
}

// ── Streaming ──────────────────────────────────────────────────────────

class Stream {
  constructor(private readonly http: HttpClient) {}

  async createSession(input: {
    type: 'webrtc' | 'rtmp' | 'hls';
    room?: string;
    metadata?: Record<string, unknown>;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/stream/sessions', {
      method: 'POST',
      body: input,
    });
  }

  async listSessions(opts?: { type?: string; room?: string }): Promise<PlatformRecord[]> {
    const { sessions } = await this.http.request<{ sessions: PlatformRecord[] }>(
      `/v1/platform/stream/sessions${qs({ type: opts?.type, room: opts?.room })}`,
    );
    return sessions;
  }

  async getSession(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/stream/sessions/${id}`);
  }

  async join(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/stream/sessions/${id}/join`, {
      method: 'POST',
    });
  }

  async leave(id: string): Promise<void> {
    await this.http.request(`/v1/platform/stream/sessions/${id}/leave`, { method: 'POST' });
  }

  async end(id: string, reason?: string): Promise<void> {
    await this.http.request(`/v1/platform/stream/sessions/${id}/end`, {
      method: 'POST',
      body: reason ? { reason } : {},
    });
  }

  async stats(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/stream/stats');
  }
}

// ── Analytics ──────────────────────────────────────────────────────────

class Analytics {
  constructor(private readonly http: HttpClient) {}

  async track(input: {
    eventType: string;
    eventName: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await this.http.request('/v1/platform/analytics/track', {
      method: 'POST',
      body: input,
    });
  }

  async queryEvents(opts?: {
    eventType?: string;
    eventName?: string;
    userId?: string;
    limit?: number;
    offset?: number;
  }): Promise<PlatformRecord[]> {
    const { events } = await this.http.request<{ events: PlatformRecord[] }>(
      `/v1/platform/analytics/events${qs({
        eventType: opts?.eventType,
        eventName: opts?.eventName,
        userId: opts?.userId,
        limit: opts?.limit,
        offset: opts?.offset,
      })}`,
    );
    return events;
  }

  async eventStats(eventType: string): Promise<PlatformRecord[]> {
    const { stats } = await this.http.request<{ stats: PlatformRecord[] }>(
      `/v1/platform/analytics/stats${qs({ eventType })}`,
    );
    return stats;
  }

  async apiUsage(apiKeyId?: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/analytics/api-usage${qs({ apiKeyId })}`);
  }
}

// ── Quotas ─────────────────────────────────────────────────────────────

class Quotas {
  constructor(private readonly http: HttpClient) {}

  async set(input: {
    projectId: string;
    resource: string;
    limit: number;
    period?: 'hour' | 'day' | 'month';
  }): Promise<void> {
    await this.http.request('/v1/platform/quotas', {
      method: 'POST',
      body: input,
    });
  }

  async list(projectId?: string): Promise<PlatformRecord[]> {
    const { quotas } = await this.http.request<{ quotas: PlatformRecord[] }>(
      `/v1/platform/quotas${qs({ projectId })}`,
    );
    return quotas;
  }

  async check(projectId: string, resource: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(
      `/v1/platform/quotas/check${qs({ projectId, resource })}`,
    );
  }

  async recordUsage(input: { projectId: string; resource: string; amount?: number }): Promise<void> {
    await this.http.request('/v1/platform/quotas/usage', {
      method: 'POST',
      body: input,
    });
  }
}

// ── Data export ────────────────────────────────────────────────────────

class DataExport {
  constructor(private readonly http: HttpClient) {}

  async create(input: {
    name: string;
    format: 'json' | 'csv' | 'sql' | 'parquet';
    tables: string[];
    projectId?: string;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/data-exports', {
      method: 'POST',
      body: input,
    });
  }

  async list(): Promise<PlatformRecord[]> {
    const { exports: exps } = await this.http.request<{ exports: PlatformRecord[] }>(
      '/v1/platform/data-exports',
    );
    return exps;
  }

  async get(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/data-exports/${id}`);
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/data-exports/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Data residency ─────────────────────────────────────────────────────

class Residency {
  constructor(private readonly http: HttpClient) {}

  async set(input: {
    projectId: string;
    region: string;
    compliance: string[];
    enforced?: boolean;
  }): Promise<void> {
    await this.http.request('/v1/platform/data-residency', {
      method: 'POST',
      body: input,
    });
  }

  async list(region?: string): Promise<PlatformRecord[]> {
    const { residency } = await this.http.request<{ residency: PlatformRecord[] }>(
      `/v1/platform/data-residency${qs({ region })}`,
    );
    return residency;
  }

  async get(projectId: string): Promise<PlatformRecord> {
    const { residency } = await this.http.request<{ residency: PlatformRecord }>(
      `/v1/platform/data-residency/${projectId}`,
    );
    return residency;
  }

  async checkCompliance(projectId: string, regulation: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(
      `/v1/platform/data-residency/${projectId}/compliance/${regulation}`,
    );
  }
}

// ── Lifecycle ──────────────────────────────────────────────────────────

class Lifecycle {
  constructor(private readonly http: HttpClient) {}

  async create(input: {
    resource: string;
    action: 'retain' | 'archive' | 'delete' | 'tier';
    conditions: Record<string, unknown>;
    enabled?: boolean;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/lifecycle/policies', {
      method: 'POST',
      body: input,
    });
  }

  async list(resource?: string): Promise<PlatformRecord[]> {
    const { policies } = await this.http.request<{ policies: PlatformRecord[] }>(
      `/v1/platform/lifecycle/policies${qs({ resource })}`,
    );
    return policies;
  }

  async update(id: string, patch: Record<string, unknown>): Promise<PlatformRecord> {
    const { updated } = await this.http.request<{ updated: PlatformRecord }>(
      `/v1/platform/lifecycle/policies/${id}`,
      { method: 'PATCH', body: patch },
    );
    return updated;
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/lifecycle/policies/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Media jobs ─────────────────────────────────────────────────────────

class Media {
  constructor(private readonly http: HttpClient) {}

  async createJob(input: {
    type: 'image' | 'video' | 'audio';
    operation: 'thumbnail' | 'transcode' | 'extract_audio' | 'compress' | 'resize' | 'watermark';
    sourceUrl: string;
    options?: Record<string, unknown>;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/media/jobs', {
      method: 'POST',
      body: input,
    });
  }

  async list(status?: string): Promise<PlatformRecord[]> {
    const { jobs } = await this.http.request<{ jobs: PlatformRecord[] }>(
      `/v1/platform/media/jobs${qs({ status })}`,
    );
    return jobs;
  }

  async get(id: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/media/jobs/${id}`);
  }

  async stats(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/media/stats');
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/media/jobs/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Distributed cache ──────────────────────────────────────────────────

class DistCache {
  constructor(private readonly http: HttpClient) {}

  async get(key: string, namespace?: string): Promise<unknown> {
    const { value } = await this.http.request<{ value: unknown }>(
      `/v1/platform/cache/${encodeURIComponent(key)}${qs({ namespace })}`,
    );
    return value;
  }

  async set(input: { key: string; value: unknown; ttl?: number; namespace?: string }): Promise<void> {
    await this.http.request('/v1/platform/cache', {
      method: 'POST',
      body: input,
    });
  }

  async delete(key: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/cache/${encodeURIComponent(key)}`,
      { method: 'DELETE' },
    );
    return deleted;
  }

  async stats(namespace?: string): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>(`/v1/platform/cache/stats${qs({ namespace })}`);
  }
}

// ── CDN ────────────────────────────────────────────────────────────────

class Cdn {
  constructor(private readonly http: HttpClient) {}

  async create(input: {
    name: string;
    provider: string;
    origin: string;
    cacheTtl?: number;
    enabled?: boolean;
    rules?: Record<string, unknown>;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/cdn/configs', {
      method: 'POST',
      body: input,
    });
  }

  async list(enabled?: boolean): Promise<PlatformRecord[]> {
    const { configs } = await this.http.request<{ configs: PlatformRecord[] }>(
      `/v1/platform/cdn/configs${qs({ enabled: enabled === undefined ? undefined : String(enabled) })}`,
    );
    return configs;
  }

  async stats(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/cdn/stats');
  }

  async delete(id: string): Promise<PlatformRecord> {
    const { deleted } = await this.http.request<{ deleted: PlatformRecord }>(
      `/v1/platform/cdn/configs/${id}`,
      { method: 'DELETE' },
    );
    return deleted;
  }
}

// ── Typing ─────────────────────────────────────────────────────────────

class Typing {
  constructor(private readonly http: HttpClient) {}

  async set(input: { room: string; isTyping: boolean }): Promise<void> {
    await this.http.request('/v1/platform/typing', {
      method: 'POST',
      body: input,
    });
  }

  async get(room: string): Promise<PlatformRecord[]> {
    const { users } = await this.http.request<{ users: PlatformRecord[] }>(
      `/v1/platform/typing/${encodeURIComponent(room)}`,
    );
    return users;
  }
}

// ── Tracing ────────────────────────────────────────────────────────────

class Tracing {
  constructor(private readonly http: HttpClient) {}

  async start(input: {
    service: string;
    operation: string;
    attributes?: Record<string, unknown>;
  }): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/tracing/traces', {
      method: 'POST',
      body: input,
    });
  }

  async list(opts?: { service?: string; status?: string; limit?: number }): Promise<PlatformRecord[]> {
    const { traces } = await this.http.request<{ traces: PlatformRecord[] }>(
      `/v1/platform/tracing/traces${qs({ service: opts?.service, status: opts?.status, limit: opts?.limit })}`,
    );
    return traces;
  }

  async get(traceId: string): Promise<PlatformRecord[]> {
    const { trace } = await this.http.request<{ trace: PlatformRecord[] }>(
      `/v1/platform/tracing/traces/${traceId}`,
    );
    return trace;
  }

  async stats(): Promise<PlatformRecord> {
    return this.http.request<PlatformRecord>('/v1/platform/tracing/stats');
  }
}

// ── GraphQL (federated) ─────────────────────────────────────────────────

class Graphql {
  constructor(private readonly http: HttpClient) {}

  async schema(): Promise<{ sdl: string; federated: boolean; federationUrl?: string }> {
    return this.http.request('/v1/graphql/schema');
  }

  async query(input: { query: string; variables?: Record<string, unknown>; operationName?: string }): Promise<{ data?: unknown; errors?: Array<{ message: string }> }> {
    return this.http.request('/v1/graphql', { method: 'POST', body: input });
  }
}

// ── Platform facade ────────────────────────────────────────────────────

export class Platform {
  readonly capabilities: Capabilities;
  readonly phone: PhoneAuth;
  readonly passkeys: Passkeys;
  readonly orgs: Orgs;
  readonly abac: Abac;
  readonly docdb: DocDb;
  readonly procedures: Procedures;
  readonly backups: Backups;
  readonly queue: Queue;
  readonly idempotency: Idempotency;
  readonly searchRank: SearchRank;
  readonly notifications: NotificationsExt;
  readonly ai: Ai;
  readonly stream: Stream;
  readonly analytics: Analytics;
  readonly quotas: Quotas;
  readonly dataExport: DataExport;
  readonly residency: Residency;
  readonly lifecycle: Lifecycle;
  readonly media: Media;
  readonly cache: DistCache;
  readonly cdn: Cdn;
  readonly typing: Typing;
  readonly tracing: Tracing;
  readonly branching: Branching;
  readonly graphql: Graphql;

  constructor(http: HttpClient) {
    this.capabilities = new Capabilities(http);
    this.phone = new PhoneAuth(http);
    this.passkeys = new Passkeys(http);
    this.orgs = new Orgs(http);
    this.abac = new Abac(http);
    this.docdb = new DocDb(http);
    this.procedures = new Procedures(http);
    this.backups = new Backups(http);
    this.queue = new Queue(http);
    this.idempotency = new Idempotency(http);
    this.searchRank = new SearchRank(http);
    this.notifications = new NotificationsExt(http);
    this.ai = new Ai(http);
    this.stream = new Stream(http);
    this.analytics = new Analytics(http);
    this.quotas = new Quotas(http);
    this.dataExport = new DataExport(http);
    this.residency = new Residency(http);
    this.lifecycle = new Lifecycle(http);
    this.media = new Media(http);
    this.cache = new DistCache(http);
    this.cdn = new Cdn(http);
    this.typing = new Typing(http);
    this.tracing = new Tracing(http);
    this.branching = new Branching(http);
    this.graphql = new Graphql(http);
  }
}
