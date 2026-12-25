import type { ReactElement } from 'react';
import { StatusDot } from './Glass.js';
import { SidebarThemeToggle } from './ThemeToggle.js';

// Refactored 2026-12-22: minimal core. Policies 1/13 + Functions 3/13 + Webhooks 4/13 + Notifications 5/13 + Audit 6/13 + Vector 7/13 + Media 8/13 + Cron 9/13 + Billing 10/13 + Shield 11/13 + Flags 12/13 + Apps 13/13 + BYOK OAuth restored hardened 2026-12-23 per owner.
export type PageKey =
  | 'overview'
  | 'marketplace'
  | 'database'
  | 'sql'
  | 'realtime'
  | 'storage'
  | 'auth'
  | 'policies'
  | 'functions'
  | 'webhooks'
  | 'notifications'
  | 'audit'
  | 'vector'
  | 'media'
  | 'cron'
  | 'billing'
  | 'shield'
  | 'flags'
  | 'apps'
  | 'oauth'
  | 'api-keys'
  | 'platform';

interface NavItem {
  key: PageKey;
  label: string;
  hint: string;
  icon: ReactElement;
}

const icons: Record<PageKey, ReactElement> = {
  overview: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </svg>
  ),
  database: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" />
      <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </svg>
  ),
  realtime: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M2 12h4l3-8 4 16 3-8h6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  storage: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M21 8v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8" />
      <path d="M2 8l10-5 10 5-10 5L2 8z" strokeLinejoin="round" />
    </svg>
  ),
  sql: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" />
      <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </svg>
  ),
  auth: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3" />
    </svg>
  ),
  'api-keys': (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3" />
    </svg>
  ),
  policies: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M9 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 12c0 5-3.5 7.5-8.5 9C7.5 19.5 4 17 4 12V6l8.5-3L21 6v6z" strokeLinejoin="round" />
    </svg>
  ),
  functions: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M14 2H9a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" strokeLinejoin="round" />
      <path d="M10 13l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  webhooks: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M16 8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h3" />
      <path d="M10 12l2 2 4-4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="4" r="2.5" />
    </svg>
  ),
  notifications: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M6 8a6 6 0 0 1 12 0c0 7-6 11-6 11S6 15 6 8" />
      <path d="M10.5 19a1.5 1.5 0 0 0 3 0" />
    </svg>
  ),
  audit: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
  vector: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx="11" cy="11" r="6" />
      <path d="M15.5 15.5L21 21" />
      <circle cx="11" cy="11" r="2" />
    </svg>
  ),
  media: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M3 14l5-5 4 4 3-3 6 6" />
    </svg>
  ),
  cron: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l4 2" />
    </svg>
  ),
  billing: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 3h-4a2 2 0 0 0-2 2v2h8V7a2 2 0 0 0-2-2z" />
      <line x1="8" y1="12" x2="16" y2="12" />
      <line x1="8" y1="16" x2="16" y2="16" />
    </svg>
  ),
  shield: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M12 2l4 4v6c0 4-2.5 6-4 8-1.5-2-4-4-4-8V6l4-4z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  flags: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" y1="22" x2="4" y2="15" />
    </svg>
  ),
  apps: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  ),
  oauth: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx="12" cy="7" r="4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
      <path d="M12 11v4M9 14h6" />
    </svg>
  ),
  marketplace: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M3 9l9-5 9 5-9 5-9-5z" strokeLinejoin="round" />
      <path d="M3 9v9l9 5 9-5V9" />
      <path d="M12 14V24" />
      <path d="M7 10.5l5 2.5 5-2.5" />
    </svg>
  ),
  platform: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="9" strokeDasharray="2 4" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" strokeLinecap="round" />
    </svg>
  ),
};

type NavGroup = { title: string; items: Array<{ key: PageKey; label: string; hint: string }> };
const groups: NavGroup[] = [
  { title: 'Discover', items: [
    { key: 'marketplace', label: 'Marketplace', hint: 'boilerplates · free & paid' },
  ]},
  { title: 'Core', items: [
    { key: 'overview', label: 'Command Center', hint: 'engine vitals' },
    { key: 'database', label: 'Database', hint: '/v1/db' },
    { key: 'sql', label: 'SQL Console', hint: '/v1/sql' },
    { key: 'realtime', label: 'Live Stream', hint: '/v1/realtime' },
    { key: 'storage', label: 'Storage', hint: '/v1/storage' },
  ]},
  { title: 'Auth & Security', items: [
    { key: 'auth', label: 'Auth & Token', hint: '/v1/auth' },
    { key: 'oauth', label: 'OAuth BYOK', hint: '/v1/auth/byok AES' },
    { key: 'api-keys', label: 'API Keys', hint: '/v1/api-keys' },
    { key: 'shield', label: 'Shield', hint: '/v1/shield 600/60s' },
    { key: 'policies', label: 'Policies', hint: '/v1/policies' },
  ]},
  { title: 'Build', items: [
    { key: 'functions', label: 'Functions', hint: '/functions/:name 3s/32MB' },
    { key: 'apps', label: 'Apps', hint: '/v1/apps 10 cap' },
    { key: 'cron', label: 'Cron Jobs', hint: '/v1/cron 10 cap' },
    { key: 'flags', label: 'Feature Flags', hint: '/v1/flags server-eval' },
  ]},
  { title: 'Integrate', items: [
    { key: 'webhooks', label: 'Webhooks', hint: '/v1/webhooks SSRF+' },
    { key: 'notifications', label: 'Notifications', hint: '/v1/notifications AES' },
    { key: 'vector', label: 'Vector Search', hint: '/v1/vector 5k cap' },
    { key: 'media', label: 'Media', hint: '/v1/storage/transform' },
  ]},
  { title: 'Observe', items: [
    { key: 'audit', label: 'Audit Trail', hint: '/v1/audit hash+90d' },
    { key: 'billing', label: 'Billing', hint: '/v1/billing HMAC' },
    { key: 'platform', label: 'Platform', hint: '/v1/platform' },
  ]},
];

export function Sidebar({
  active,
  onNavigate,
  email,
  engineOnline,
  onLogout,
}: {
  active: PageKey;
  onNavigate: (key: PageKey) => void;
  email: string;
  engineOnline: boolean;
  onLogout: () => void;
}) {
  return (
    <aside
      className="fixed inset-y-0 left-0 z-20 flex w-[248px] flex-col border-r backdrop-blur-2xl"
      style={{
        background: 'var(--glass-bg)',
        borderColor: 'var(--glass-border)',
        boxShadow: 'var(--shadow-glass)',
      }}
    >
      <div className="tracking-line absolute inset-y-0 left-0 w-[2.5px]" />
      <div className="flex items-center gap-3 px-5 pb-6 pt-5">
        <div className="gradient-ring h-12 w-12 shrink-0 rounded-[14px]">
          <div className="flex h-full w-full items-center justify-center rounded-[12.5px]" style={{ background: 'var(--surface)' }}>
            <img src="/logo.png" alt="Vortex" className="h-9 w-9 object-contain" />
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[14px] font-bold tracking-[0.16em] leading-none" style={{ color: 'var(--text-primary)' }}>VORTEX</div>
          <div className="mt-0.5 font-mono text-[9px] tracking-widest" style={{ color: 'var(--text-faint)' }}>CONSOLE v0.1.0</div>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="px-3 pb-1.5 text-[9px] font-semibold uppercase tracking-[0.22em]" style={{ color: 'var(--text-faint)' }}>{g.title}</div>
            <div className="space-y-1">
              {g.items.map((item) => (
                <button key={item.key} onClick={() => onNavigate(item.key)} aria-current={active === item.key ? 'page' : undefined} className={`nav-item ${active === item.key ? 'active' : ''}`} title={item.hint}>
                  <span style={{ color: active === item.key ? 'var(--accent-text)' : 'var(--text-faint)' }}>{icons[item.key]}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-medium leading-tight truncate">{item.label}</span>
                    <span className="block font-mono text-[9px] truncate" style={{ color: 'var(--text-faint)' }}>{item.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="space-y-2 p-3">
        <SidebarThemeToggle />
        <div
          className="space-y-2 rounded-[14px] border p-3"
          style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}
        >
          <div className="flex items-center gap-2">
            <StatusDot status={engineOnline ? 'live' : 'off'} />
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>{engineOnline ? 'Engine connected' : 'Engine offline'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono text-[10px]" style={{ color: 'var(--text-faint)' }} title={email}>{email}</span>
            <button
              onClick={onLogout}
              className="shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition hover:brightness-110"
              style={{
                borderColor: 'var(--glass-border)',
                color: 'var(--text-muted)',
                background: 'var(--surface)',
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
