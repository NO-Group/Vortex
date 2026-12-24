import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  PieChart, Pie, Cell,
} from 'recharts';
import { api, getToken, type Health, type QueryResult, type StorageObject, type StorageStats } from '../lib/api.js';
import { formatBytes } from '../lib/format.js';
import { PageTitle, Chip, GlassCard, Skeleton } from '../components/Glass.js';
import { NodeCard, LoadBar } from '../components/NodeCard.js';
import { useTheme } from '../lib/theme.js';

const iconAuth = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <rect x="4" y="10" width="16" height="11" rx="2" />
    <path d="M8 10V7a4 4 0 1 1 8 0v3" />
  </svg>
);
const iconDb = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <ellipse cx="12" cy="5" rx="8" ry="3" />
    <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
    <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </svg>
);
const iconRt = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <path d="M2 12h4l3-8 4 16 3-8h6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const iconStore = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
    <path d="M21 8v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8" />
    <path d="M2 8l10-5 10 5-10 5L2 8z" strokeLinejoin="round" />
  </svg>
);

export function Overview({ wsConnections }: { wsConnections: number | null }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [noteCount, setNoteCount] = useState<number | null>(null);
  const [objects, setObjects] = useState<StorageObject[] | null>(null);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [wsHistory, setWsHistory] = useState<Array<{ t: string; connections: number }>>([]);
  const [storageDist, setStorageDist] = useState<Array<{ name: string; value: number }>>([]);

  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const gridStroke = isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.06)';
  const tickColor = isLight ? '#64748b' : '#94a3b8';
  const tooltipBg = isLight ? 'rgba(255,255,255,0.96)' : 'rgba(15,23,42,0.96)';
  const tooltipBorder = isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)';

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try { const h = await api.get<Health>('/healthz'); if (alive) setHealth(h); } catch { if (alive) setHealth(null); }
      try { const q = await api.post<QueryResult>('/v1/db/notes/query', { select: ['id'], limit: 500 }); if (alive) setNoteCount(q.count); } catch { if (alive) setNoteCount(null); }
      try { const list = await api.get<{ objects: StorageObject[] }>('/v1/storage/list'); if (alive) setObjects(list.objects); } catch { if (alive) setObjects(null); }
      try {
        const stats = await api.get<StorageStats>('/v1/storage/stats');
        if (alive) {
          setStorageStats(stats);
          const buckets: Array<{ name: string; value: number }> = [];
          if (stats.byBucket) for (const [name, data] of Object.entries(stats.byBucket)) buckets.push({ name, value: data.count });
          else buckets.push({ name: 'objects', value: stats.totalObjects ?? 0 });
          setStorageDist(buckets);
        }
      } catch { if (alive) setStorageStats(null); }
      const connCount = wsConnections ?? health?.realtime.connections ?? 0;
      if (alive && connCount > 0) {
        const now = new Date();
        setWsHistory((prev) => {
          const entry = { t: now.toLocaleTimeString(), connections: connCount };
          return [...prev, entry].slice(-30);
        });
      }
    };
    void load();
    const timer = window.setInterval(load, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [wsConnections]);

  const loading = health === null && noteCount === null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle title="Vortex" accent="Command Center" subtitle="All backend microservices, one engine core — live vitals below." />
        <div className="flex items-center gap-2 flex-wrap">
          <Chip tone="green"><span className="status-dot status-live" /> engine {health?.version ?? '—'}</Chip>
          <Chip tone="cyan">{wsConnections ?? 0} ws clients</Chip>
          {getToken() && <Chip tone="blue">jwt active</Chip>}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[228px]" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <NodeCard name="Auth Gateway" endpoint="POST /v1/auth/*" status="live" icon={iconAuth} accent="#4f7cff" metrics={[{ label: 'hashing', value: 'bcrypt · 12 rounds' }, { label: 'tokens', value: 'JWT · HS256' }, { label: 'session', value: 'active' }]} footer={<LoadBar color="#4f7cff" />} />
          <NodeCard name="Database Engine" endpoint="ANY /v1/db/:table" status={noteCount === null ? 'warn' : 'live'} icon={iconDb} accent="#10c495" metrics={[{ label: 'driver', value: 'postgresql · knex' }, { label: 'notes rows', value: noteCount === null ? 'n/a' : String(noteCount) }, { label: 'rbac', value: 'owner-scoped' }]} footer={<LoadBar color="#10c495" delay={0.4} />} />
          <NodeCard name="Realtime Hub" endpoint="WS /v1/realtime" status={health ? 'live' : 'warn'} icon={iconRt} accent="#0fc2ee" metrics={[{ label: 'connections', value: String(wsConnections ?? health?.realtime.connections ?? 0) }, { label: 'fan-out', value: 'pub/sub · ~4ms' }, { label: 'heartbeat', value: '30s sweep' }]} footer={<LoadBar color="#0fc2ee" delay={0.8} />} />
          <NodeCard name="Storage Gateway" endpoint="ANY /v1/storage" status={objects === null ? 'warn' : 'live'} icon={iconStore} accent="#f0a0c0" metrics={[{ label: 'driver', value: 'local disk' }, { label: 'objects', value: objects === null ? 'n/a' : String(objects.length) }, { label: 'usage', value: storageStats ? formatBytes(storageStats.totalSize) : 'n/a' }, { label: 'presign', value: 'HMAC · 15 min' }]} footer={<LoadBar color="#f0a0c0" delay={1.2} />} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard className="p-5 lg:col-span-2">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Realtime Connections — Live Trend</div>
          {wsHistory.length > 1 ? (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={wsHistory} margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="t" tick={{ fill: tickColor, fontSize: 10 }} axisLine={{ stroke: gridStroke }} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={{ stroke: gridStroke }} tickLine={false} />
                <Tooltip contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }} />
                <Line type="monotone" dataKey="connections" stroke="#0fc2ee" strokeWidth={2.2} dot={{ fill: '#0fc2ee', r: 2.5 }} activeDot={{ r: 5, fill: '#0fc2ee' }} />
              </LineChart>
            </ResponsiveContainer>
          ) : <div className="py-12 text-center text-sm" style={{ color: 'var(--text-faint)' }}>Waiting for realtime connections…</div>}
        </GlassCard>

        <GlassCard className="p-5">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Storage Distribution</div>
          {storageDist.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={storageDist} cx="50%" cy="50%" outerRadius={75} innerRadius={42} dataKey="value" label={({ name, value }: any) => `${name}: ${value}`} stroke="none">
                  {storageDist.map((_, i) => <Cell key={i} fill={['#4f7cff', '#10c495', '#0fc2ee', '#f0a0c0', '#a38cff', '#f59e0b'][i % 6]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: tooltipBg, border: `1px solid ${tooltipBorder}`, borderRadius: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          ) : <div className="py-12 text-center text-sm" style={{ color: 'var(--text-faint)' }}>No storage data</div>}
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <GlassCard className="p-5 lg:col-span-2">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Engine Stack</div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[{ k: 'runtime', v: 'node · esm' }, { k: 'database', v: 'postgres 16' }, { k: 'realtime', v: 'ws pub/sub' }, { k: 'storage', v: 's3-compatible' }].map((x) => (
              <div key={x.k} className="rounded-xl border px-3.5 py-3" style={{ background: 'var(--surface)', borderColor: 'var(--stroke)' }}>
                <div className="text-[11px] uppercase tracking-widest font-medium" style={{ color: 'var(--text-faint)' }}>{x.k}</div>
                <div className="mt-1 font-mono text-xs font-medium" style={{ color: 'var(--text-primary)' }}>{x.v}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-xl border p-4 font-mono text-xs leading-relaxed" style={{ background: 'var(--canvas-soft)', borderColor: 'var(--stroke)', color: 'var(--text-muted)' }}>
            <span style={{ color: 'var(--success)' }}>➜</span> ready — mutate any table and watch the Live Stream page. <span style={{ color: 'var(--focus)' }}>vortex:subscribe</span> to <span style={{ color: 'var(--danger)' }}>table:*</span> for the full firehose.
          </div>
        </GlassCard>

        <GlassCard className="p-5">
          <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Quick Actions</div>
          <div className="mt-4 space-y-2">
            {[{ label: 'Open database console', hash: '#/database' }, { label: 'Watch live event stream', hash: '#/realtime' }, { label: 'Upload an object', hash: '#/storage' }, { label: 'Manage policies', hash: '#/policies' }, { label: 'Inspect access token', hash: '#/auth' }, { label: 'Manage API keys', hash: '#/api-keys' }, { label: 'View platform', hash: '#/platform' }].map((a) => (
              <a key={a.hash} href={a.hash} className="flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-medium transition hover:opacity-90" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--text-secondary)' }}>{a.label}<span style={{ color: 'var(--text-faint)' }}>→</span></a>
            ))}
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-5">
        <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Platform Status</div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          {[{ label: 'Auth', value: health ? 'Online' : 'Offline' }, { label: 'Database', value: noteCount !== null ? `${noteCount} rows` : 'Offline' }, { label: 'Realtime', value: `${wsConnections ?? 0} clients` }, { label: 'Storage', value: storageStats ? formatBytes(storageStats.totalSize) : 'Offline' }, { label: 'Edge Cache', value: 'Active' }, { label: 'Functions', value: 'Ready' }, { label: 'Push', value: 'Web Push' }].map((s) => (
            <div key={s.label} className="rounded-xl border px-3 py-3" style={{ background: 'var(--surface)', borderColor: 'var(--stroke)' }}>
              <div className="text-[11px] uppercase tracking-widest font-medium" style={{ color: 'var(--text-faint)' }}>{s.label}</div>
              <div className="mt-1 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{s.value}</div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
