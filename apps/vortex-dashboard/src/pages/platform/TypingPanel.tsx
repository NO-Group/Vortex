import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api.js';
import { Banner, GlassButton, GradientButton } from '../../components/Glass.js';

/** Typing indicators — set my status + see who's typing in a room. */
export function TypingPanel() {
  const [room, setRoom] = useState('');
  const [users, setUsers] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleSet = async (isTyping: boolean) => {
    setError('');
    try {
      await api.post('/v1/platform/typing', { room: room.trim(), isTyping });
      setNotice(isTyping ? `Typing in "${room.trim()}" ✓` : `Stopped typing in "${room.trim()}" ✓`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to set typing');
    }
  };

  const handleGet = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.get<{ users: Record<string, unknown>[] }>(
        `/v1/platform/typing/${encodeURIComponent(room.trim())}`,
      );
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>Typing Indicators</h2>
        <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>
          Presence for chat rooms — set your status, see who's typing.
        </p>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}
      <form onSubmit={handleGet} style={{ display: 'flex', gap: '12px', alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>Room</label>
          <input className="input-vortex w-full px-3 py-2 text-sm" value={room} onChange={(e: ChangeEvent<HTMLInputElement>) => setRoom(e.target.value)} placeholder="general" />
        </div>
        <GradientButton type="submit">Who's typing?</GradientButton>
      </form>
      <div style={{ display: 'flex', gap: '8px' }}>
        <GlassButton onClick={() => void handleSet(true)}>I'm typing</GlassButton>
        <GlassButton onClick={() => void handleSet(false)}>Stopped</GlassButton>
      </div>
      {users.length > 0 && (
        <pre style={{ fontSize: '12px', color: '#e2e8f0', background: 'rgba(0,0,0,0.3)', padding: '12px', borderRadius: '8px', overflow: 'auto' }}>
          {JSON.stringify(users, null, 2)}
        </pre>
      )}
    </div>
  );
}
