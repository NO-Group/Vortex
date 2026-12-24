import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api.js';
import { Banner, GlassButton, GradientButton } from '../../components/Glass.js';

/** Distributed cache — get / set / delete / stats. */
export function CachePanel() {
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [ttl, setTtl] = useState('');
  const [namespace, setNamespace] = useState('');
  const [result, setResult] = useState('');
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  const ns = () => (namespace.trim() ? `?namespace=${encodeURIComponent(namespace.trim())}` : '');

  const handleGet = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.get<{ value: unknown }>(
        `/v1/platform/cache/${encodeURIComponent(key.trim())}${ns()}`,
      );
      setResult(JSON.stringify(res.value, null, 2));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to get');
    }
  };

  const handleSet = async () => {
    setError('');
    try {
      await api.post('/v1/platform/cache', {
        key: key.trim(),
        value: value.trim() ? JSON.parse(value) : value,
        ttl: ttl ? Number(ttl) : undefined,
        namespace: namespace.trim() || undefined,
      });
      setResult(`Set "${key.trim()}" ✓`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to set');
    }
  };

  const handleDelete = async () => {
    setError('');
    try {
      await api.del(`/v1/platform/cache/${encodeURIComponent(key.trim())}`);
      setResult(`Deleted "${key.trim()}" ✓`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete');
    }
  };

  const handleStats = async () => {
    setError('');
    try {
      setStats(await api.get<Record<string, unknown>>(`/v1/platform/cache/stats${ns()}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load stats');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>Distributed Cache</h2>
        <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
          Key/value cache with TTL and namespaces.
        </p>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      <form onSubmit={handleGet} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Key</label>
          <input className="input-vortex w-full px-3 py-2 text-sm" value={key} onChange={(e: ChangeEvent<HTMLInputElement>) => setKey(e.target.value)} placeholder="session:123" />
        </div>
        <div>
          <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Value (JSON)</label>
          <input className="input-vortex w-full px-3 py-2 text-sm" value={value} onChange={(e: ChangeEvent<HTMLInputElement>) => setValue(e.target.value)} placeholder='{"theme":"dark"}' />
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>TTL (seconds)</label>
            <input className="input-vortex w-full px-3 py-2 text-sm" type="number" value={ttl} onChange={(e: ChangeEvent<HTMLInputElement>) => setTtl(e.target.value)} placeholder="3600" />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Namespace</label>
            <input className="input-vortex w-full px-3 py-2 text-sm" value={namespace} onChange={(e: ChangeEvent<HTMLInputElement>) => setNamespace(e.target.value)} placeholder="app" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <GradientButton type="submit">Get</GradientButton>
          <GlassButton onClick={handleSet}>Set</GlassButton>
          <GlassButton onClick={handleDelete}>Delete</GlassButton>
          <GlassButton onClick={handleStats}>Stats</GlassButton>
        </div>
      </form>
      {result && (
        <pre style={{ fontSize: '12px', color: '#e2e8f0', background: 'rgba(0,0,0,0.3)', padding: '12px', borderRadius: '8px', overflow: 'auto' }}>
          {result}
        </pre>
      )}
      {stats && (
        <pre style={{ fontSize: '12px', color: '#e2e8f0', background: 'rgba(0,0,0,0.3)', padding: '12px', borderRadius: '8px', overflow: 'auto' }}>
          {JSON.stringify(stats, null, 2)}
        </pre>
      )}
    </div>
  );
}
