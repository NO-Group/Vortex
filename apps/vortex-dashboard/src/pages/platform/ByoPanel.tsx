import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';

interface Caps { id: string; category: string; name: string; status: string; metadata?: Record<string, unknown> }

export function ByoPanel() {
  const [caps, setCaps] = useState<Caps[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ capabilities: Caps[] }>('/v1/platform/capabilities')
      .then((r) => setCaps(r.capabilities ?? []))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const byo = caps.filter((c) => ['ai.moderation', 'streaming.rtmp', 'streaming.hls', 'api.graphql'].includes(c.id));

  return (
    <div className="space-y-6">
      <div className="glass p-6">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">BYO Hooks — hardened</h2>
        <p className="mt-2 text-xs text-slate-500">
          All BYO webhooks are HMAC-SHA256 signed (<span className="font-mono text-slate-300">x-vortex-signature</span>), 5s timeout, 2 retries, 30s circuit-breaker after 3 failures, fail-open. Secrets from <span className="font-mono text-slate-300">BYO_WEBHOOK_SECRET</span> or <span className="font-mono text-slate-300">JWT_SECRET</span>.
        </p>
        {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
        <div className="mt-4 grid grid-cols-1 gap-3">
          {byo.map((c) => (
            <div key={c.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm text-slate-200">{c.id}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${c.status === 'available' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-blue-500/20 text-blue-400'}`}>{c.status}</span>
              </div>
              <div className="mt-1 text-xs text-slate-500">{c.name}</div>
              {typeof c.metadata?.note === 'string' && <div className="mt-2 text-xs text-slate-400">{c.metadata.note}</div>}
            </div>
          ))}
        </div>
      </div>

      <div className="glass p-6">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Env vars to enable</h3>
        <div className="mt-3 grid grid-cols-1 gap-2 text-xs font-mono">
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">AI_MODERATION_WEBHOOK=https://your-llm.example/moderate</div>
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">STREAM_RTMP_WEBHOOK=https://your-media.example/provision</div>
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">STREAM_HLS_WORKER_URL=https://your-packager.example</div>
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">GRAPHQL_FEDERATION_URL=https://your-apollo-router.example/graphql</div>
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">GRAPHQL_FEDERATION_TIMEOUT_MS=5000</div>
          <div className="rounded-lg bg-black/50 border border-white/5 px-3 py-2 text-slate-300">BYO_WEBHOOK_SECRET=long-random (or falls back to JWT_SECRET)</div>
        </div>
        <p className="mt-3 text-xs text-slate-500">When unset, local fallbacks handle requests end-to-end — you stay on Vortex without external services.</p>
      </div>
    </div>
  );
}
