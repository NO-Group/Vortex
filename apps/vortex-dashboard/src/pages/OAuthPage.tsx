import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { GlassCard, GlassButton, PageTitle, Chip, Banner, StatusDot } from '../components/Glass.js';

const ALL_PROVIDERS = [
  { name: 'google', label: 'Google', color: '#EA4335' },
  { name: 'github', label: 'GitHub', color: '#333' },
  { name: 'gitlab', label: 'GitLab', color: '#FC6D26' },
  { name: 'discord', label: 'Discord', color: '#5865F2' },
  { name: 'apple', label: 'Apple', color: '#333' },
  { name: 'microsoft', label: 'Microsoft', color: '#0078D4' },
  { name: 'twitter', label: 'Twitter / X', color: '#1DA1F2' },
  { name: 'facebook', label: 'Facebook', color: '#1877F2' },
  { name: 'oidc', label: 'Generic OIDC', color: '#5E8CFF' },
  { name: 'custom', label: 'Custom OAuth2', color: '#10B981' },
];

interface Provider {
  id: string;
  name: string;
  displayName: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
  enabled: boolean;
  createdAt: string;
}
interface Account { id: string; userId: string; provider: string; providerUserId: string; providerEmail: string | null; linkedAt: string; }

export function OAuthPage() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [publicProviders, setPublicProviders] = useState<{ name: string; displayName: string; scopes: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({ name: 'google', clientId: '', clientSecret: '', scopes: '', displayName: '', discoveryUrl: '', authUrl: '', tokenUrl: '', userinfoUrl: '', enabled: true });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [my, pub, acc] = await Promise.all([
        api.get<{ providers: Provider[] }>('/v1/auth/byok/my/providers'),
        api.get<{ providers: { name: string; displayName: string; scopes: string }[] }>('/v1/auth/byok/providers'),
        api.get<{ accounts: Account[] }>('/v1/auth/byok/accounts'),
      ]);
      setProviders(my.providers ?? []);
      setPublicProviders(pub.providers ?? []);
      setAccounts(acc.accounts ?? []);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!form.clientId || !form.clientSecret) { setError('Client ID and Secret required (BYOK — your keys, encrypted at rest)'); return; }
    setSaving(true); setError(null);
    try {
      await api.post('/v1/auth/byok/my/providers', {
        name: form.name, clientId: form.clientId, clientSecret: form.clientSecret,
        scopes: form.scopes || undefined, displayName: form.displayName || undefined,
        discoveryUrl: form.discoveryUrl || undefined, authUrl: form.authUrl || undefined,
        tokenUrl: form.tokenUrl || undefined, userinfoUrl: form.userinfoUrl || undefined, enabled: form.enabled,
      });
      setNotice(`BYOK provider "${form.name}" saved — secret encrypted with AES-256-GCM`);
      setForm({ ...form, clientId: '', clientSecret: '' });
      await load();
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  };
  const remove = async (name: string) => {
    if (!confirm(`Remove BYOK ${name}?`)) return;
    await api.del(`/v1/auth/byok/my/providers/${name}`); setNotice(`Removed ${name}`); await load();
  };
  const unlink = async (p: string) => {
    await api.del(`/v1/auth/byok/accounts/${p}`); setNotice(`Unlinked ${p}`); await load();
  };
  const start = (p: string) => { window.location.href = `/v1/auth/byok/oauth/${p}/start?redirect=${encodeURIComponent('/#/auth')}`; };

  return (
    <div className="space-y-6 animate-fade-in">
      <PageTitle title="OAuth" accent="BYOK" subtitle="Bring Your Own Keys — /v1/auth/byok — secrets encrypted AES-256-GCM, per-user ownership, OIDC discovery + rate limited" />

      {error && <Banner tone="error">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      <GlassCard className="rounded-[18px] p-4 text-[12px] text-slate-400">BYOK means <b className="text-white">your client_id/secret</b> — Vortex never ships shared OAuth keys. Add your own Google/GitHub/OIDC app; others can sign in through your configured provider. Public catalog shows {publicProviders.length} enabled provider(s) across all owners.</GlassCard>

      <GlassCard className="rounded-[18px] p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Your BYOK Providers ({providers.length})</h2>
        {loading ? <div className="skeleton h-12 w-full rounded-xl" /> : providers.length === 0 ? <p className="text-[13px] text-slate-400">No BYOK providers yet. Add one below.</p> : (
          <div className="space-y-2">{providers.map(p => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
              <div className="flex-1"><span className="text-[13px] font-medium text-white">{p.displayName}</span> <span className="font-mono text-[10px] text-slate-500">{p.name} · {p.clientId.slice(0,20)}… · {p.scopes}</span> {p.enabled ? <Chip tone="green"><StatusDot status="live"/> enabled</Chip> : <Chip tone="default">disabled</Chip>}</div>
              <GlassButton onClick={() => void remove(p.name)} className="px-3 py-1 text-[11px]">remove</GlassButton>
            </div>))}</div>)}
      </GlassCard>

      <GlassCard className="rounded-[18px] p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Public Providers (login)</h2>
        <div className="flex flex-wrap gap-2">{publicProviders.length === 0 ? <span className="text-[12px] text-slate-500">None enabled yet</span> : publicProviders.map(p => (
          <button key={`${p.name}-${p.displayName}`} onClick={() => start(p.name)} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[12px] text-white hover:bg-white/10">{p.displayName} · {p.name}</button>))}</div>
      </GlassCard>

      <GlassCard className="rounded-[18px] p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Your Linked Accounts</h2>
        {accounts.length === 0 ? <p className="text-[13px] text-slate-400">No linked accounts.</p> : <div className="space-y-2">{accounts.map(a => (
          <div key={a.id} className="flex items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"><span className="flex-1 text-[13px] text-white">{a.provider}</span><span className="font-mono text-[10px] text-slate-500">{a.providerEmail ?? a.providerUserId}</span><GlassButton onClick={() => void unlink(a.provider)} className="px-3 py-1 text-[11px]">unlink</GlassButton></div>))}</div>}
      </GlassCard>

      <GlassCard className="rounded-[18px] p-6">
        <h2 className="mb-4 text-sm font-semibold text-white">Add / Update BYOK Provider</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block"><span className="mb-1 block text-[10px] uppercase tracking-wider text-slate-500">Provider</span>
            <select value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm text-white">
              {ALL_PROVIDERS.map(d => <option key={d.name} value={d.name}>{d.label}</option>)}
            </select></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Display Name</span><input value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} placeholder="My Google" className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Client ID (your key)</span><input value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })} placeholder="xxx.apps.googleusercontent.com" className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm font-mono" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Client Secret (encrypted at rest)</span><input type="password" value={form.clientSecret} onChange={e => setForm({ ...form, clientSecret: e.target.value })} placeholder="••••••••" className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm font-mono" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Scopes</span><input value={form.scopes} onChange={e => setForm({ ...form, scopes: e.target.value })} placeholder="openid profile email" className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Discovery URL (OIDC, optional)</span><input value={form.discoveryUrl} onChange={e => setForm({ ...form, discoveryUrl: e.target.value })} placeholder="https://idp.example.com/.well-known/openid-configuration" className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm font-mono" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Auth URL (custom, optional)</span><input value={form.authUrl} onChange={e => setForm({ ...form, authUrl: e.target.value })} placeholder="https://..." className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm font-mono" /></label>
          <label className="block"><span className="mb-1 block text-[10px] uppercase text-slate-500">Token URL (custom, optional)</span><input value={form.tokenUrl} onChange={e => setForm({ ...form, tokenUrl: e.target.value })} placeholder="https://..." className="input-vortex w-full rounded-lg px-3 py-2.5 text-sm font-mono" /></label>
        </div>
        <div className="mt-4 flex gap-3"><GlassButton onClick={() => void save()} disabled={saving} className="px-5 py-2">{saving ? 'Saving…' : 'Save BYOK Provider'}</GlassButton></div>
        <p className="mt-3 text-[11px] text-slate-500">Callback URL to set in your provider console: <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-white">/v1/auth/byok/oauth/{form.name}/callback</code> — secrets never leave encrypted storage; rate limited 30/15m.</p>
      </GlassCard>
    </div>
  );
}
