import { useState } from 'react';
import { api, type AuthSession } from '../lib/api';

type Mode = 'login' | 'signup';

export function AuthModal({
  open,
  onClose,
  onAuthSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onAuthSuccess: (session: AuthSession) => void;
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '', name: '' });

  if (!open) return null;

  const update = (field: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        const res = await api.post<AuthSession>('/v1/auth/signup', {
          email: form.email,
          password: form.password,
          metadata: { name: form.name },
        });
        onAuthSuccess(res);
      } else {
        const res = await api.post<AuthSession>('/v1/auth/login', {
          email: form.email,
          password: form.password,
        });
        onAuthSuccess(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 backdrop-blur-sm animate-fade-in" style={{ background: 'var(--overlay)' }} />

      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-strong relative w-full max-w-md p-8 sm:p-10 shadow-2xl animate-fade-in"
        style={{ boxShadow: '0 24px 48px rgba(0,0,0,0.28)' }}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-xl border transition hover:opacity-80"
          style={{ background: 'var(--surface)', borderColor: 'var(--stroke)', color: 'var(--text-muted)' }}
          aria-label="Close"
        >
          ✕
        </button>

        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/logo.png" alt="Vortex" className="h-14 w-14 rounded-xl" style={{ border: '1px solid var(--stroke)' }} />
          <h2 className="mt-4 text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            {mode === 'login' ? 'Sign in to your Vortex console' : 'Start building with Vortex'}
          </p>
        </div>

        <div className="mb-6 flex gap-1 rounded-xl border p-1" style={{ background: 'var(--canvas-soft)', borderColor: 'var(--stroke)' }}>
          <ModeToggle
            active={mode === 'login'}
            onClick={() => { setMode('login'); setError(null); }}
            label="Sign In"
          />
          <ModeToggle
            active={mode === 'signup'}
            onClick={() => { setMode('signup'); setError(null); }}
            label="Sign Up"
          />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <Field
              label="Full Name"
              type="text"
              name="name"
              placeholder="Ada Lovelace"
              value={form.name}
              onChange={(v) => update('name', v)}
            />
          )}
          <Field
            label="Email"
            type="email"
            name="email"
            placeholder="you@vortex.io"
            value={form.email}
            onChange={(v) => update('email', v)}
          />
          <Field
            label="Password"
            type="password"
            name="password"
            placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
            value={form.password}
            onChange={(v) => update('password', v)}
          />

          {error && (
            <div className="rounded-xl border px-4 py-3 text-sm animate-fade-in" style={{ background: 'color-mix(in srgb, var(--danger) 8%, var(--surface))', borderColor: 'color-mix(in srgb, var(--danger) 18%, transparent)', color: 'var(--danger)' }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-kinetic w-full !py-3">
            {loading ? (
              <span className="inline-flex items-center gap-2">
                <Spinner />
                {mode === 'login' ? 'Authenticating…' : 'Creating account…'}
              </span>
            ) : (
              mode === 'login' ? 'Sign In' : 'Create Account'
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-xs" style={{ color: 'var(--text-faint)' }}>
          {mode === 'login' ? (
            <>
              No account?{' '}
              <button onClick={() => { setMode('signup'); setError(null); }} className="font-medium hover:underline" style={{ color: 'var(--focus)' }}>
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button onClick={() => { setMode('login'); setError(null); }} className="font-medium hover:underline" style={{ color: 'var(--focus)' }}>
                Sign in
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function ModeToggle({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-all duration-200"
      style={
        active
          ? { background: 'var(--accent-bg)', color: 'var(--accent-text)', border: '1px solid var(--accent-border)', boxShadow: '0 1px 6px color-mix(in srgb, var(--focus) 12%, transparent)' }
          : { color: 'var(--text-muted)', border: '1px solid transparent' }
      }
    >
      {label}
    </button>
  );
}

function Field({
  label, type, name, placeholder, value, onChange,
}: {
  label: string; type: string; name: string; placeholder: string;
  value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>{label}</label>
      <input
        type={type}
        name={name}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="input-vortex w-full text-sm !py-3"
        required
      />
    </div>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" opacity="0.2" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
