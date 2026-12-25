import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  api,
  clearToken,
  getStoredUser,
  getToken,
  isTokenExpired,
  markSignIn,
  setStoredUser,
  setToken,
  type AuthSession,
  type Health,
  type StoredUser,
  type TableEvent,
} from './lib/api.js';
import { RealtimeClient, type RealtimeStatus } from './lib/realtime.js';
import { Background } from './components/Background.js';
import { Sidebar, type PageKey } from './components/Sidebar.js';
import { LandingPage } from './components/LandingPage.js';
import { Login } from './pages/Login.js';
import { Overview } from './pages/Overview.js';
import { DatabasePage } from './pages/DatabasePage.js';
import { SqlPage } from './pages/SqlPage.js';
import { RealtimePage } from './pages/RealtimePage.js';
import { StoragePage } from './pages/StoragePage.js';
import { AuthPage } from './pages/AuthPage.js';
import { PolicyPage } from './pages/PolicyPage.js';
import ApiKeysPage from './pages/ApiKeysPage.js';
import { PlatformPage } from './pages/PlatformPage.js';
import { FunctionsPage } from './pages/FunctionsPage.js';
import { WebhookPage } from './pages/WebhookPage.js';
import { NotificationPage } from './pages/NotificationPage.js';
import AuditPage from './pages/AuditPage.js';
import VectorPage from './pages/VectorPage.js';
import { MediaPage } from './pages/MediaPage.js';
import CronPage from './pages/CronPage.js';
import { BillingPage } from './pages/BillingPage.js';
import { ShieldPage } from './pages/ShieldPage.js';
import FlagsPage from './pages/FlagsPage.js';
import { AppsPage } from './pages/AppsPage.js';
import { OAuthPage } from './pages/OAuthPage.js';
import { MarketplacePage } from './pages/MarketplacePage.js';

const PAGES: PageKey[] = [
  'overview',
  'marketplace',
  'database',
  'sql',
  'realtime',
  'storage',
  'auth',
  'policies',
  'functions',
  'webhooks',
  'notifications',
  'audit',
  'vector',
  'media',
  'cron',
  'billing',
  'shield',
  'flags',
  'apps',
  'oauth',
  'api-keys',
  'platform',
];

interface Session {
  user: StoredUser;
  token: string;
}

function pageFromHash(): PageKey {
  const key = window.location.hash.replace(/^#\/?/, '') as PageKey;
  return PAGES.includes(key) ? key : 'overview';
}

function restoreSession(): Session | null {
  const token = getToken();
  const user = getStoredUser();
  if (!token || !user) return null;
  if (isTokenExpired(token)) {
    clearToken();
    return null;
  }
  return { user, token };
}

export default function App() {
  const [session, setSession] = useState<Session | null>(() => restoreSession());
  const [page, setPage] = useState<PageKey>(pageFromHash);
  const [events, setEvents] = useState<TableEvent[]>([]);
  const [rtStatus, setRtStatus] = useState<RealtimeStatus>('offline');
  const [wsConnections, setWsConnections] = useState<number | null>(null);
  const [client, setClient] = useState<RealtimeClient | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileNav, setMobileNav] = useState(false);

  const authed = session !== null;

  useEffect(() => {
    const token = getToken();
    if (!authed || !token) return;
    const rt = new RealtimeClient({
      onStatus: setRtStatus,
      onEvent: (evt) => setEvents((prev) => [...prev.slice(-299), evt]),
    });
    rt.connect(token);
    rt.subscribe('table:*');
    setClient(rt);
    return () => {
      rt.disconnect();
      setClient(null);
    };
  }, [authed]);

  useEffect(() => {
    if (!authed) return;
    let alive = true;
    const poll = async () => {
      try {
        const h = await api.get<Health>('/healthz');
        if (alive) setWsConnections(h.realtime.connections);
      } catch {}
    };
    void poll();
    const t = window.setInterval(poll, 4000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, [authed]);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash());
      setMobileNav(false);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((key: PageKey) => {
    window.location.hash = `#/${key}`;
    setPage(key);
    setMobileNav(false);
  }, []);

  const signIn = useCallback((next: AuthSession) => {
    setToken(next.token);
    setStoredUser(next.user);
    markSignIn();
    setSession({ user: next.user, token: next.token });
    setNotice(null);
  }, []);

  const signOut = useCallback((reason?: string, detail?: string) => {
    clearToken();
    setSession(null);
    setEvents([]);
    setRtStatus('offline');
    setClient(null);
    setNotice(
      reason === 'expired'
        ? `Session ended: ${detail ?? 'your session expired'} — please sign in again.`
        : null,
    );
    window.location.hash = '#/overview';
  }, []);

  useEffect(() => {
    const onLogout = (e: Event) => {
      const d = (e as CustomEvent<{ reason?: string; path?: string; message?: string }>).detail;
      signOut(d?.reason, d?.path ? `${d.message ?? 'unauthorized'} (${d.path})` : d?.message);
    };
    window.addEventListener('vortex:logout', onLogout);
    return () => window.removeEventListener('vortex:logout', onLogout);
  }, [signOut]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('magic');
    if (!token) return;
    params.delete('magic');
    const clean = `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', clean);
    void (async () => {
      try {
        const session = await api.post<AuthSession>('/v1/auth/magic-link/verify', { token });
        if (session?.token && session?.user) {
          signIn(session);
          setNotice('Signed in via email link.');
        }
      } catch (err) {
        setNotice(`Sign-in link failed: ${err instanceof Error ? err.message : 'invalid or expired'}`);
      }
    })();
  }, [signIn]);

  const clearEvents = useCallback(() => setEvents([]), []);

  const content = useMemo(() => {
    switch (page) {
      case 'database':
        return <DatabasePage />;
      case 'sql':
        return <SqlPage isAdmin={session?.user.role === 'admin'} />;
      case 'realtime':
        return client ? <RealtimePage client={client} status={rtStatus} events={events} onClear={clearEvents} /> : null;
      case 'storage':
        return <StoragePage />;
      case 'auth':
        return <AuthPage user={session?.user ?? null} onLogout={() => signOut()} />;
      case 'policies':
        return <PolicyPage isAdmin={session?.user.role === 'admin'} />;
      case 'functions':
        return <FunctionsPage />;
      case 'webhooks':
        return <WebhookPage />;
      case 'notifications':
        return <NotificationPage />;
      case 'audit':
        return <AuditPage />;
      case 'vector':
        return <VectorPage />;
      case 'media':
        return <MediaPage />;
      case 'cron':
        return <CronPage />;
      case 'billing':
        return <BillingPage isAdmin={session?.user.role === 'admin'} />;
      case 'shield':
        return <ShieldPage />;
      case 'flags':
        return <FlagsPage />;
      case 'marketplace':
        return <MarketplacePage />;
      case 'apps':
        return <AppsPage />;
      case 'oauth':
        return <OAuthPage />;
      case 'api-keys':
        return <ApiKeysPage />;
      case 'platform':
        return <PlatformPage />;
      default:
        return <Overview wsConnections={wsConnections} />;
    }
  }, [page, client, rtStatus, events, clearEvents, session, signOut, wsConnections]);

  if (!authed && window.location.hash.includes('/login')) {
    return <Login onLogin={signIn} notice={notice} />;
  }

  return (
    <>
      <Background />
      {!authed ? (
        <LandingPage onAuthSuccess={signIn} />
      ) : (
        <div className="min-h-screen">
          {/* Mobile topbar */}
          <header
            className="sticky top-0 z-20 flex items-center justify-between border-b px-4 py-3 backdrop-blur-xl lg:hidden"
            style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}
          >
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileNav((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border"
                style={{ background: 'var(--surface)', borderColor: 'var(--stroke)', color: 'var(--text-primary)' }}
                aria-label="Toggle navigation"
              >
                <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d={mobileNav ? 'M6 18L18 6M6 6l12 12' : 'M3 6h18M3 12h18M3 18h18'} />
                </svg>
              </button>
              <span className="text-sm font-bold tracking-[0.14em]" style={{ color: 'var(--text-primary)' }}>VORTEX</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                <span className={`status-dot status-${rtStatus === 'online' ? 'live' : 'off'}`} /> {rtStatus}
              </span>
            </div>
          </header>

          {/* Sidebar — desktop fixed, mobile drawer */}
          <div className={`${mobileNav ? 'block' : 'hidden'} lg:block`}>
            {mobileNav && (
              <div className="fixed inset-0 z-10 bg-black/20 backdrop-blur-sm lg:hidden" onClick={() => setMobileNav(false)} />
            )}
            <Sidebar active={page} onNavigate={navigate} email={session.user.email} engineOnline={rtStatus === 'online'} onLogout={() => signOut()} />
          </div>

          <main className="min-h-screen p-4 sm:p-6 lg:ml-[248px] lg:p-8 transition-[margin] duration-200">
            <div className="mx-auto max-w-6xl animate-fade-in">{content}</div>
          </main>
        </div>
      )}
    </>
  );
}
