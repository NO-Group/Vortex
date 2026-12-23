import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { GlassButton, GlassTextArea } from '../../components/Glass.js';

export function GraphqlPanel() {
  const [schema, setSchema] = useState<{ sdl?: string; federated?: boolean; federationUrl?: string } | null>(null);
  const [query, setQuery] = useState('{ health }');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ sdl: string; federated: boolean; federationUrl?: string }>('/v1/graphql/schema')
      .then((s) => setSchema(s))
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  const run = async () => {
    setErr(null);
    try {
      const res = await api.post<unknown>('/v1/graphql', { query });
      setResult(res);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  if (loading) return <div className="text-xs text-slate-500">Loading GraphQL schema…</div>;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">GraphQL — federated gateway</h2>
        <p className="mt-2 text-xs text-slate-500">
          {schema?.federated ? `Federated via ${schema.federationUrl}` : 'Local fallback (set GRAPHQL_FEDERATION_URL for full federation).'} HMAC-signed proxy forwards <span className="font-mono text-slate-300">x-vortex-auth</span> + <span className="font-mono text-slate-300">x-vortex-signature</span>.
        </p>
        {schema?.sdl && (
          <pre className="mt-4 overflow-auto rounded-xl bg-black/30 p-4 text-xs text-slate-300">{schema.sdl}</pre>
        )}
        {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-6 backdrop-blur-xl">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Try a query</h3>
        <GlassTextArea value={query} onChange={(e) => setQuery(e.target.value)} placeholder="{ health }" rows={4} />
        <div className="mt-3 flex gap-2">
          <GlassButton onClick={() => void run()}>Run query</GlassButton>
          <GlassButton onClick={() => setQuery('{ health }')}>Reset</GlassButton>
        </div>
        {result && <pre className="mt-4 overflow-auto rounded-xl bg-black/30 p-4 text-xs text-emerald-300">{JSON.stringify(result, null, 2)}</pre>}
      </div>
    </div>
  );
}
