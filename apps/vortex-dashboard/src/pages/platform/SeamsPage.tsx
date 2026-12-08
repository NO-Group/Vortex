import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';

interface Capability { id: string; category: string; name: string; status: string; }
interface AuditEntry { id: string; action: string; resource_type: string; resource_id: string | null; created_at: string; metadata?: Record<string, unknown> }

const CRED_MATRIX: Array<{ family: string; routes: string; credentials: string; status: 'ok' | 'jwt-only' }> = [
  { family: 'Auth',          routes: '/v1/auth/*',           credentials: 'JWT + session',              status: 'jwt-only' },
  { family: 'API Keys',      routes: '/v1/api-keys/*',       credentials: 'JWT (creates all 3 key types)', status: 'jwt-only' },
  { family: 'Database',      routes: '/v1/db/*',             credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Storage',       routes: '/v1/storage/*',        credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Functions',     routes: '/functions/*',         credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Chat',          routes: '/v1/chat/*',           credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Vector',        routes: '/v1/vector/*',         credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Search',        routes: '/v1/search/fulltext',  credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Realtime',      routes: '/v1/realtime (WS)',    credentials: 'JWT token in vortex:auth',   status: 'ok' },
  { family: 'Platform (25)', routes: '/v1/platform/*',        credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'JASON',         routes: '/v1/jason/*',           credentials: 'JWT · vortex_live_ · vortex_pk_ · vortex_sk_', status: 'ok' },
  { family: 'Audit / Webhooks / Audit log', routes: '/v1/audit/*, /v1/webhooks/*', credentials: 'JWT (sensitive)', status: 'jwt-only' },
  { family: 'Admin',         routes: '/v1/policies, /v1/insights, /v1/sql', credentials: 'JWT admin role', status: 'jwt-only' },
];

const PLATFORM_SEAMS = [
  'Audit log (vortex_audit_log)',
  'Webhooks (x-vortex-signature)',
  'Realtime bus → /v1/realtime (table:platform_events)',
  'Analytics (analytics.track)',
];

export function SeamsPage() {
  const [caps, setCaps] = useState<Capability[]>([]);
  const [events, setEvents] = useState<AuditEntry[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [c, a] = await Promise.all([
          api.get<{ capabilities: Capability[] }>('/v1/platform/capabilities').catch(() => ({ capabilities: [] })),
          api.get<{ entries: AuditEntry[] }>('/v1/audit/log?limit=30').catch(() => ({ entries: [] })),
        ]);
        if (!alive) return;
        setCaps(c.capabilities ?? []);
        // filter to platform-emitted audit entries
        setEvents((a.entries ?? []).filter(e => e.action?.startsWith('platform.')).slice(0, 20));
      } catch (e: any) { if (alive) setErr(e.message ?? String(e)); }
    })();
    return () => { alive = false; };
  }, []);

  return (
    <div className="space-y-6">
      {/* 1 — Credential coverage */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Credential Matrix — every feature has a Vortex-native key path</h2>
        <p className="mt-2 text-xs text-slate-500">
          Vortex publishable keys are <span className="font-mono text-slate-300">vortex_pk_</span> (anon-safe, browser OK) and{' '}
          <span className="font-mono text-slate-300">vortex_sk_</span> (service, full) — not a Supabase copy. Data-plane features accept them; auth internals stay JWT-gated.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-white/[0.08] text-left text-xs text-slate-500">
              <th className="py-2 pr-4 font-medium">Family</th><th className="py-2 pr-4 font-medium">Routes</th><th className="py-2 pr-4 font-medium">Credentials</th><th className="py-2 font-medium">Seam</th>
            </tr></thead>
            <tbody>{CRED_MATRIX.map(r => (
              <tr key={r.family} className="border-b border-white/[0.04]">
                <td className="py-2 pr-4 font-medium text-slate-200">{r.family}</td>
                <td className="py-2 pr-4 font-mono text-xs text-slate-400">{r.routes}</td>
                <td className="py-2 pr-4 text-xs text-slate-300">{r.credentials}</td>
                <td className="py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === 'ok' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>{r.status === 'ok' ? 'Vortex keys ✓' : 'intentional'}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">Legend — <span className="text-emerald-400">green</span> = publishable path exists · <span className="text-amber-400">amber</span> = intentionally JWT-gated (auth, admin, webhooks).</p>
      </div>

      {/* 2 — Platform event seam */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Platform Seam — every mutation fans out</h2>
        <p className="mt-2 text-xs text-slate-500">
          Every state-changing <span className="font-mono text-slate-300">/v1/platform/*</span> route emits via <span className="font-mono text-slate-300">platform/events.ts</span> → audit + webhooks + realtime + analytics. Failures never break the mutation.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PLATFORM_SEAMS.map(s => <span key={s} className="rounded-full bg-cyan-500/15 px-3 py-1 text-xs text-cyan-300">{s}</span>)}
        </div>
        <div className="mt-6">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Recent platform events (from audit log)</h3>
          {err ? <p className="mt-2 text-xs text-red-400">{err}</p>
          : events.length === 0 ? <p className="mt-2 text-xs text-slate-500">No platform.* audit entries yet — create a backup, enqueue a queue job, or create a doc collection to see the seam fire.</p>
          : <div className="mt-3 overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b border-white/[0.08] text-left text-slate-500"><th className="py-2 pr-4">Time</th><th className="py-2 pr-4">Action</th><th className="py-2 pr-4">Resource</th><th className="py-2">ID</th></tr></thead>
            <tbody>{events.map(e => <tr key={e.id} className="border-b border-white/[0.04]"><td className="py-1.5 pr-4 text-slate-400">{new Date(e.created_at).toLocaleString()}</td><td className="py-1.5 pr-4 font-mono text-cyan-300">{e.action}</td><td className="py-1.5 pr-4 text-slate-300">{e.resource_type}</td><td className="py-1.5 font-mono text-slate-500">{e.resource_id ?? '—'}</td></tr>)}</tbody></table></div>}
        </div>
      </div>

      {/* 3 — Capability registry */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Capability Registry — {caps.length} capabilities</h2>
        {caps.length === 0 ? <p className="mt-2 text-xs text-slate-500">Seed the registry (POST /v1/platform/capabilities or run migrations).</p>
        : <div className="mt-3 grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">{caps.map(c => (
            <div key={c.id} className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2">
              <div><div className="font-mono text-xs text-slate-200">{c.id}</div><div className="text-xs text-slate-500">{c.category}</div></div>
              <span className={`rounded-full px-2 py-0.5 text-xs ${c.status === 'available' ? 'bg-emerald-500/20 text-emerald-400' : c.status === 'beta' ? 'bg-blue-500/20 text-blue-400' : 'bg-amber-500/20 text-amber-400'}`}>{c.status}</span>
            </div>))}</div>}
      </div>
    </div>
  );
}
