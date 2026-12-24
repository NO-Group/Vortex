import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api.js';
import { Banner, GlassButton, GradientButton, Skeleton } from '../../components/Glass.js';
import { DataTable } from '../../components/DataTable.js';

/** Phone OTP — request / verify (public signup flow) + my OTPs. */
export function PhonePanel() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [otps, setOtps] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await api.get<{ otps: Record<string, unknown>[] }>('/v1/platform/phone/otps');
      setOtps(res.otps);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load OTPs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRequest = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.post('/v1/platform/phone/request-otp', { phone: phone.trim() });
      setNotice(`OTP requested for ${phone.trim()}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to request OTP');
    }
  };

  const handleVerify = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    try {
      await api.post('/v1/platform/phone/verify-otp', { phone: phone.trim(), code: code.trim() });
      setNotice('OTP verified ✓');
      setCode('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to verify OTP');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>Phone OTP</h2>
          <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
            One-time codes for phone sign-in (public — no token needed to request/verify).
          </p>
        </div>
        <GlassButton onClick={() => void load()}>↻ Refresh</GlassButton>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}
      <form onSubmit={handleRequest} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Phone</label>
          <input className="input-vortex w-full px-3 py-2 text-sm" value={phone} onChange={(e: ChangeEvent<HTMLInputElement>) => setPhone(e.target.value)} placeholder="+2348012345678" />
        </div>
        <GradientButton type="submit">Request OTP</GradientButton>
      </form>
      <form onSubmit={handleVerify} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Code</label>
          <input className="input-vortex w-full px-3 py-2 text-sm" value={code} onChange={(e: ChangeEvent<HTMLInputElement>) => setCode(e.target.value)} placeholder="123456" />
        </div>
        <GradientButton type="submit">Verify</GradientButton>
      </form>
      {loading ? <Skeleton className="h-40" /> : <DataTable rows={otps} />}
    </div>
  );
}
