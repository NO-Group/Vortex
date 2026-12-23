import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell, Legend,
  LineChart, Line, Area, AreaChart,
} from 'recharts';
import { api } from '../lib/api.js';
import { PlatformPanel, type PanelConfig } from './platform/PlatformPanel.js';
import { CachePanel } from './platform/CachePanel.js';
import { PhonePanel } from './platform/PhonePanel.js';
import { TypingPanel } from './platform/TypingPanel.js';
import { SeamsPage } from './platform/SeamsPage.js';
import { GraphqlPanel } from './platform/GraphqlPanel.js';
import { ByoPanel } from './platform/ByoPanel.js';

interface Capability {
  id: string;
  category: string;
  name: string;
  status: string;
  version?: string;
}

interface CapabilitySummary {
  total: number;
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
}

interface AnalyticsEventStat {
  eventName: string;
  count: number;
}

interface ApiUsageStats {
  byMethod: Array<{ method: string; count: number }>;
  topEndpoints: Array<{ endpoint: string; count: number }>;
  errorCount: number;
  avgDurationMs: number;
}

const STATUS_COLORS: Record<string, string> = {
  available: '#10b981',
  beta: '#3b82f6',
  planned: '#f59e0b',
  experimental: '#8b5cf6',
};

const CATEGORY_COLORS = [
  '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b',
  '#10b981', '#6366f1', '#0ea5e9', '#f97316', '#14b8a6',
  '#a855f7', '#ef4444', '#22c55e', '#eab308', '#64748b',
];

// ── Overview tab (capability charts) ───────────────────────────────────

function OverviewTab() {
  const [capabilities, setCapabilities] = useState<Capability[]>([]);
  const [summary, setSummary] = useState<CapabilitySummary | null>(null);
  const [eventStats, setEventStats] = useState<AnalyticsEventStat[]>([]);
  const [apiUsage, setApiUsage] = useState<ApiUsageStats | null>(null);
  const [queueStats, setQueueStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [caps, sum, evts, usage, qstats] = await Promise.all([
          api.get<{ capabilities: Capability[] }>('/v1/platform/capabilities'),
          api.get<CapabilitySummary>('/v1/platform/capabilities/summary'),
          api.get<{ stats: AnalyticsEventStat[] }>('/v1/platform/analytics/stats?eventType=app_event').catch(() => null),
          api.get<ApiUsageStats>('/v1/platform/analytics/api-usage').catch(() => null),
          api.get<Record<string, number>>('/v1/platform/queue/stats').catch(() => null),
        ]);
        if (!alive) return;
        if (caps.capabilities) setCapabilities(caps.capabilities);
        if (sum) setSummary(sum);
        if (evts?.stats) setEventStats(evts.stats.slice(0, 10));
        if (usage) setApiUsage(usage);
        if (qstats) setQueueStats(qstats);
      } catch {
        /* platform endpoints may not be seeded yet */
      } finally {
        if (alive) setLoading(false);
      }
    };
    void load();
    return () => { alive = false; };
  }, []);

  const statusData = summary?.byStatus
    ? Object.entries(summary.byStatus).map(([name, value]) => ({ name, value }))
    : [];

  const categoryData = summary?.byCategory
    ? Object.entries(summary.byCategory).map(([name, value]) => ({ name, value }))
    : [];

  const lineData = eventStats.map((e) => ({ name: e.eventName, count: e.count }));

  const queueData = Object.entries(queueStats).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl">
          <div className="text-2xl font-bold text-spectrum-cyan">{summary?.total ?? 0}</div>
          <div className="text-xs text-slate-500">Total Capabilities</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl">
          <div className="text-2xl font-bold text-emerald-400">{summary?.byStatus?.available ?? 0}</div>
          <div className="text-xs text-slate-500">Available</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl">
          <div className="text-2xl font-bold text-blue-400">{summary?.byStatus?.beta ?? 0}</div>
          <div className="text-xs text-slate-500">Beta</div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl">
          <div className="text-2xl font-bold text-amber-400">{summary?.byStatus?.planned ?? 0}</div>
          <div className="text-xs text-slate-500">Planned</div>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-12 text-center text-slate-500">
          Loading platform data…
        </div>
      ) : (
        <>
          {/* Pie chart: status distribution */}
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
              Capability Status Distribution
            </h2>
            {statusData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={statusData}
                    cx="50%"
                    cy="50%"
                    outerRadius={100}
                    innerRadius={50}
                    dataKey="value"
                    label={(entry: { name?: string; value?: number }) => `${entry.name ?? ''}: ${entry.value ?? 0}`}
                  >
                    {statusData.map((entry) => (
                      <Cell key={entry.name} fill={STATUS_COLORS[entry.name] ?? '#64748b'} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(15, 23, 42, 0.95)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="py-16 text-center text-slate-500">No capability data seeded yet</div>
            )}
          </div>

          {/* Bar chart: capabilities by category */}
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
              Capabilities by Category
            </h2>
            {categoryData.length > 0 ? (
              <ResponsiveContainer width="100%" height={350}>
                <BarChart data={categoryData} margin={{ top: 10, right: 10, left: 0, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis
                    dataKey="name"
                    angle={-35}
                    textAnchor="end"
                    height={70}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    interval={0}
                  />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(15, 23, 42, 0.95)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                    cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {categoryData.map((_, i) => (
                      <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="py-16 text-center text-slate-500">No category data</div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Line chart: event activity */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Analytics — Event Activity
              </h2>
              {lineData.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={lineData} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                    <defs>
                      <linearGradient id="eventGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.6} />
                        <stop offset="100%" stopColor="#06b6d4" stopOpacity={0.05} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(15, 23, 42, 0.95)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      fill="url(#eventGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="py-16 text-center text-slate-500">No analytics events recorded</div>
              )}
            </div>

            {/* Bar chart: API usage by method */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
                API Usage by Method
              </h2>
              {apiUsage && apiUsage.byMethod.length > 0 ? (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={apiUsage.byMethod} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="method" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(15, 23, 42, 0.95)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '12px',
                      }}
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                    />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {apiUsage.byMethod.map((_, i) => (
                        <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="py-16 text-center text-slate-500">No API usage data</div>
              )}
            </div>
          </div>

          {/* Queue stats bar chart */}
          {queueData.length > 0 && (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
              <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
                Job Queue Status
              </h2>
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={queueData} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                  <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(15, 23, 42, 0.95)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                    }}
                    cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                    {queueData.map((_, i) => (
                      <Cell key={i} fill={CATEGORY_COLORS[i % CATEGORY_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Capability table */}
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
            <h2 className="mb-4 text-sm font-semibold uppercase tracking-wider text-slate-400">
              All Capabilities
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-left text-xs text-slate-500">
                    <th className="py-2 pr-4 font-medium">ID</th>
                    <th className="py-2 pr-4 font-medium">Category</th>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {capabilities.slice(0, 50).map((cap) => (
                    <tr key={cap.id} className="border-b border-white/[0.04]">
                      <td className="py-2 pr-4 font-mono text-xs text-slate-400">{cap.id}</td>
                      <td className="py-2 pr-4 text-slate-300">{cap.category}</td>
                      <td className="py-2 pr-4 text-slate-200">{cap.name}</td>
                      <td className="py-2">
                        <span
                          className="rounded-full px-2 py-0.5 text-xs font-medium"
                          style={{
                            background: `${STATUS_COLORS[cap.status] ?? '#64748b'}20`,
                            color: STATUS_COLORS[cap.status] ?? '#64748b',
                          }}
                        >
                          {cap.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Area tab configs ───────────────────────────────────────────────────

const TABS: Array<{ key: string; label: string; config?: PanelConfig; custom?: 'cache' | 'phone' | 'typing' | 'seams' | 'graphql' | 'byo' }> = [
  { key: 'seams', label: 'Seams', custom: 'seams' },
  { key: 'byo', label: 'BYO', custom: 'byo' },
  { key: 'graphql', label: 'GraphQL', custom: 'graphql' },
  { key: 'overview', label: 'Overview' },
  {
    key: 'orgs', label: 'Orgs',
    config: {
      title: 'Organizations', subtitle: 'Teams & membership.',
      listPath: '/v1/platform/orgs', listKey: 'orgs',
      createPath: '/v1/platform/orgs',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'Acme Inc' },
        { name: 'slug', label: 'Slug', placeholder: 'acme' },
      ],
      idField: 'name',
    },
  },
  {
    key: 'docdb', label: 'DocDB',
    config: {
      title: 'Document DB', subtitle: 'Collections & documents.',
      listPath: '/v1/platform/docdb/collections', listKey: 'collections',
      createPath: '/v1/platform/docdb/collections',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'posts' },
        { name: 'schema', label: 'Schema (JSON)', type: 'json', placeholder: '{"title":"string"}' },
        { name: 'indexed', label: 'Indexed', type: 'checkbox' },
      ],
      deletePath: (r) => `/v1/platform/docdb/collections/${r.id}`,
      idField: 'name',
    },
  },
  {
    key: 'procedures', label: 'Procedures',
    config: {
      title: 'Stored Procedures', subtitle: 'SQL functions you can call over HTTP.',
      listPath: '/v1/platform/procedures', listKey: 'procedures',
      createPath: '/v1/platform/procedures',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'count_users' },
        { name: 'body', label: 'Body (SQL)', type: 'textarea', required: true, placeholder: 'SELECT count(*) FROM users' },
        { name: 'language', label: 'Language', placeholder: 'sql' },
      ],
      deletePath: (r) => `/v1/platform/procedures/${r.name}`,
      idField: 'name',
    },
  },
  {
    key: 'backups', label: 'Backups',
    config: {
      title: 'Backups', subtitle: 'Database backups & restore.',
      listPath: '/v1/platform/backups', listKey: 'backups',
      createPath: '/v1/platform/backups',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'nightly' },
        { name: 'type', label: 'Type', type: 'select', options: ['full', 'incremental', 'logical'] },
      ],
      deletePath: (r) => `/v1/platform/backups/${r.id}`,
      idField: 'name',
    },
  },
  {
    key: 'queue', label: 'Queue',
    config: {
      title: 'Job Queue', subtitle: 'Background jobs with retries & DLQ.',
      listPath: '/v1/platform/queue/jobs', listKey: 'jobs',
      createPath: '/v1/platform/queue/jobs',
      createFields: [
        { name: 'type', label: 'Type', required: true, placeholder: 'send-email' },
        { name: 'payload', label: 'Payload (JSON)', type: 'json', required: true, placeholder: '{"to":"a@b.com"}' },
        { name: 'queue', label: 'Queue', placeholder: 'default' },
        { name: 'priority', label: 'Priority', type: 'number', placeholder: '5' },
        { name: 'maxAttempts', label: 'Max attempts', type: 'number', placeholder: '3' },
      ],
    },
  },
  {
    key: 'abac', label: 'ABAC',
    config: {
      title: 'ABAC Policies', subtitle: 'Attribute-based access control.',
      listPath: '/v1/platform/abac/policies', listKey: 'policies',
      createPath: '/v1/platform/abac/policies',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'owners-can-read' },
        { name: 'table_name', label: 'Table', required: true, placeholder: 'notes' },
        { name: 'action', label: 'Action', required: true, placeholder: 'select' },
        { name: 'attributes', label: 'Attributes (JSON)', type: 'json', required: true, placeholder: '{"role":"admin"}' },
        { name: 'condition', label: 'Condition (JSON)', type: 'json', required: true, placeholder: '{}' },
        { name: 'effect', label: 'Effect', type: 'select', options: ['allow', 'deny'], required: true },
        { name: 'priority', label: 'Priority', type: 'number', placeholder: '0' },
      ],
      deletePath: (r) => `/v1/platform/abac/policies/${r.id}`,
      idField: 'name',
    },
  },
  {
    key: 'media', label: 'Media',
    config: {
      title: 'Media Jobs', subtitle: 'Thumbnails, transcode, resize, watermark.',
      listPath: '/v1/platform/media/jobs', listKey: 'jobs',
      createPath: '/v1/platform/media/jobs',
      createFields: [
        { name: 'type', label: 'Type', type: 'select', options: ['image', 'video', 'audio'], required: true },
        { name: 'operation', label: 'Operation', type: 'select', options: ['thumbnail', 'transcode', 'extract_audio', 'compress', 'resize', 'watermark'], required: true },
        { name: 'sourceUrl', label: 'Source URL', required: true, placeholder: 'https://…' },
        { name: 'options', label: 'Options (JSON)', type: 'json', placeholder: '{"width":400}' },
      ],
      deletePath: (r) => `/v1/platform/media/jobs/${r.id}`,
      idField: 'operation',
    },
  },
  {
    key: 'stream', label: 'Streaming',
    config: {
      title: 'Streaming', subtitle: 'WebRTC / RTMP / HLS sessions.',
      listPath: '/v1/platform/stream/sessions', listKey: 'sessions',
      createPath: '/v1/platform/stream/sessions',
      createFields: [
        { name: 'type', label: 'Type', type: 'select', options: ['webrtc', 'rtmp', 'hls'], required: true },
        { name: 'room', label: 'Room', placeholder: 'lobby' },
        { name: 'metadata', label: 'Metadata (JSON)', type: 'json', placeholder: '{}' },
      ],
    },
  },
  {
    key: 'analytics', label: 'Analytics',
    config: {
      title: 'Analytics', subtitle: 'Track events, query activity.',
      listPath: '/v1/platform/analytics/events', listKey: 'events',
      createPath: '/v1/platform/analytics/track',
      createFields: [
        { name: 'eventType', label: 'Event type', required: true, placeholder: 'app_event' },
        { name: 'eventName', label: 'Event name', required: true, placeholder: 'button_click' },
        { name: 'metadata', label: 'Metadata (JSON)', type: 'json', placeholder: '{}' },
      ],
      createLabel: 'Track event',
    },
  },
  {
    key: 'quotas', label: 'Quotas',
    config: {
      title: 'Quotas', subtitle: 'Resource limits & metering.',
      listPath: '/v1/platform/quotas', listKey: 'quotas',
      createPath: '/v1/platform/quotas',
      createFields: [
        { name: 'projectId', label: 'Project ID', required: true },
        { name: 'resource', label: 'Resource', required: true, placeholder: 'api_calls' },
        { name: 'limit', label: 'Limit', type: 'number', required: true, placeholder: '10000' },
        { name: 'period', label: 'Period', type: 'select', options: ['hour', 'day', 'month'] },
      ],
    },
  },
  {
    key: 'exports', label: 'Exports',
    config: {
      title: 'Data Exports', subtitle: 'Export tables as JSON/CSV/SQL/Parquet.',
      listPath: '/v1/platform/data-exports', listKey: 'exports',
      createPath: '/v1/platform/data-exports',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'users-export' },
        { name: 'format', label: 'Format', type: 'select', options: ['json', 'csv', 'sql', 'parquet'], required: true },
        { name: 'tables', label: 'Tables (JSON array)', type: 'json', required: true, placeholder: '["users"]' },
        { name: 'projectId', label: 'Project ID', placeholder: 'optional' },
      ],
      deletePath: (r) => `/v1/platform/data-exports/${r.id}`,
      idField: 'name',
    },
  },
  {
    key: 'residency', label: 'Residency',
    config: {
      title: 'Data Residency', subtitle: 'Region pinning & compliance.',
      listPath: '/v1/platform/data-residency', listKey: 'residency',
      createPath: '/v1/platform/data-residency',
      createFields: [
        { name: 'projectId', label: 'Project ID', required: true },
        { name: 'region', label: 'Region', required: true, placeholder: 'eu-west-1' },
        { name: 'compliance', label: 'Compliance (JSON array)', type: 'json', required: true, placeholder: '["GDPR"]' },
        { name: 'enforced', label: 'Enforced', type: 'checkbox' },
      ],
    },
  },
  {
    key: 'lifecycle', label: 'Lifecycle',
    config: {
      title: 'Lifecycle Policies', subtitle: 'Retain / archive / delete / tier rules.',
      listPath: '/v1/platform/lifecycle/policies', listKey: 'policies',
      createPath: '/v1/platform/lifecycle/policies',
      createFields: [
        { name: 'resource', label: 'Resource', required: true, placeholder: 'storage_objects' },
        { name: 'action', label: 'Action', type: 'select', options: ['retain', 'archive', 'delete', 'tier'], required: true },
        { name: 'conditions', label: 'Conditions (JSON)', type: 'json', required: true, placeholder: '{"older_than_days":90}' },
        { name: 'enabled', label: 'Enabled', type: 'checkbox' },
      ],
      deletePath: (r) => `/v1/platform/lifecycle/policies/${r.id}`,
      idField: 'resource',
    },
  },
  { key: 'cache', label: 'Cache', custom: 'cache' },
  {
    key: 'cdn', label: 'CDN',
    config: {
      title: 'CDN', subtitle: 'CDN configs & cache rules.',
      listPath: '/v1/platform/cdn/configs', listKey: 'configs',
      createPath: '/v1/platform/cdn/configs',
      createFields: [
        { name: 'name', label: 'Name', required: true, placeholder: 'main-cdn' },
        { name: 'provider', label: 'Provider', required: true, placeholder: 'cloudflare' },
        { name: 'origin', label: 'Origin', required: true, placeholder: 'https://origin.example.com' },
        { name: 'cacheTtl', label: 'Cache TTL (s)', type: 'number', placeholder: '3600' },
        { name: 'enabled', label: 'Enabled', type: 'checkbox' },
      ],
      deletePath: (r) => `/v1/platform/cdn/configs/${r.id}`,
      idField: 'name',
    },
  },
  {
    key: 'tracing', label: 'Tracing',
    config: {
      title: 'Tracing', subtitle: 'Distributed traces.',
      listPath: '/v1/platform/tracing/traces', listKey: 'traces',
      createPath: '/v1/platform/tracing/traces',
      createFields: [
        { name: 'service', label: 'Service', required: true, placeholder: 'api' },
        { name: 'operation', label: 'Operation', required: true, placeholder: 'checkout' },
        { name: 'attributes', label: 'Attributes (JSON)', type: 'json', placeholder: '{}' },
      ],
    },
  },
  { key: 'typing', label: 'Typing', custom: 'typing' },
  {
    key: 'ai', label: 'AI',
    config: {
      title: 'AI Moderation', subtitle: 'Content moderation queue, tags & recommendations.',
      listPath: '/v1/platform/ai/moderation', listKey: 'items',
      createPath: '/v1/platform/ai/moderation/submit',
      createFields: [
        { name: 'contentType', label: 'Content type', required: true, placeholder: 'post' },
        { name: 'contentId', label: 'Content ID', required: true },
        { name: 'content', label: 'Content', type: 'textarea', required: true },
      ],
      createLabel: 'Submit for moderation',
    },
  },
  {
    key: 'notifications', label: 'Notifs',
    config: {
      title: 'Notifications (ext)', subtitle: 'Preferences & queued deliveries.',
      listPath: '/v1/platform/notifications/queue', listKey: 'notifications',
      createPath: '/v1/platform/notifications/enqueue',
      createFields: [
        { name: 'eventType', label: 'Event type', required: true, placeholder: 'welcome' },
        { name: 'payload', label: 'Payload (JSON)', type: 'json', required: true, placeholder: '{}' },
        { name: 'priority', label: 'Priority', type: 'number', placeholder: '5' },
      ],
      createLabel: 'Enqueue notification',
    },
  },
  { key: 'phone', label: 'Phone', custom: 'phone' },
  {
    key: 'passkeys', label: 'Passkeys',
    config: {
      title: 'Passkeys', subtitle: 'WebAuthn credentials for this account.',
      listPath: '/v1/platform/passkeys', listKey: 'passkeys',
      deletePath: (r) => `/v1/platform/passkeys/${r.id}`,
      idField: 'credentialId',
    },
  },
  {
    key: 'search', label: 'Search',
    config: {
      title: 'Search Ranking', subtitle: 'Field weights & trending.',
      listPath: '/v1/platform/search/ranking', listKey: 'rankings',
      createPath: '/v1/platform/search/ranking',
      createFields: [
        { name: 'index', label: 'Index', required: true, placeholder: 'posts' },
        { name: 'field', label: 'Field', required: true, placeholder: 'title' },
        { name: 'weight', label: 'Weight', type: 'number', required: true, placeholder: '2' },
        { name: 'boost', label: 'Boost', type: 'number', placeholder: '1' },
      ],
    },
  },
  {
    key: 'idempotency', label: 'Idempotency',
    config: {
      title: 'Idempotency Keys', subtitle: 'Keys for safe retries (read-only).',
      listPath: '/v1/platform/idempotency', listKey: 'keys',
    },
  },
];

// ── Page shell ─────────────────────────────────────────────────────────

export function PlatformPage() {
  const [tab, setTab] = useState('overview');
  const active = TABS.find((t) => t.key === tab) ?? TABS[0]!;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Platform</h1>
        <p className="mt-1 text-sm text-slate-400">
          Capability layer — 25 services, 107 routes. One console for the whole backend.
        </p>
      </div>

      <div
        style={{
          display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px',
          scrollbarWidth: 'thin',
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              whiteSpace: 'nowrap', padding: '6px 14px', borderRadius: '999px',
              fontSize: '12px', fontWeight: 500, cursor: 'pointer',
              border: '1px solid rgba(255,255,255,0.1)',
              background: tab === t.key ? 'rgba(94,140,255,0.18)' : 'rgba(255,255,255,0.04)',
              color: tab === t.key ? '#93c5fd' : '#94a3b8',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab />}
      {active.custom === 'cache' && <CachePanel />}
      {active.custom === 'phone' && <PhonePanel />}
      {active.custom === 'typing' && <TypingPanel />}
      {active.custom === 'seams' && <SeamsPage />}
      {active.custom === 'graphql' && <GraphqlPanel />}
      {active.custom === 'byo' && <ByoPanel />}
      {active.config && <PlatformPanel config={active.config} />}
    </div>
  );
}
