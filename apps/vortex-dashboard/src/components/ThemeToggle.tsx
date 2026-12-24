import { useTheme, type Theme } from '../lib/theme.js';

function IconSun({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx={12} cy={12} r={4} />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}
function IconMoon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}
function IconVortex({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <circle cx={12} cy={12} r={3} />
      <circle cx={12} cy={12} r={8} strokeDasharray="2.5 3.5" />
      <path d="M12 4v2M12 18v2M4 12h2M18 12h2" strokeLinecap="round" />
    </svg>
  );
}
function IconMonitor({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x={2} y={3} width={20} height={14} rx={2} />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

const OPTIONS: Array<{ key: Theme; label: string; icon: React.ReactNode; hint: string }> = [
  { key: 'light', label: 'Light', icon: <IconSun />, hint: 'Warm paper — daylight' },
  { key: 'dark', label: 'Dark', icon: <IconMoon />, hint: 'Slate — eye-friendly dark' },
  { key: 'vortex', label: 'Vortex', icon: <IconVortex />, hint: 'Signature — pure OLED + neon' },
  { key: 'system', label: 'System', icon: <IconMonitor />, hint: 'Follows your OS' },
];

export function ThemeToggle({ variant = 'pill' }: { variant?: 'pill' | 'icon' }) {
  const { theme, setTheme } = useTheme();

  if (variant === 'icon') {
    return (
      <button
        onClick={() => {
          const idx = OPTIONS.findIndex((o) => o.key === theme);
          const next = OPTIONS[(idx + 1) % OPTIONS.length]!;
          setTheme(next.key);
        }}
        className="theme-toggle-icon flex h-9 w-9 items-center justify-center rounded-xl border bg-[var(--glass-bg)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
        aria-label={`Switch theme (current: ${theme})`}
        title={`Theme: ${theme} — click to switch`}
      >
        {OPTIONS.find((o) => o.key === theme)?.icon}
      </button>
    );
  }

  return (
    <div
      className="theme-toggle flex items-center gap-0.5 rounded-full border p-1"
      style={{ background: 'var(--glass-bg)', borderColor: 'var(--border-glass)' }}
      role="radiogroup"
      aria-label="Color theme"
    >
      {OPTIONS.map((opt) => {
        const active = theme === opt.key;
        return (
          <button
            key={opt.key}
            onClick={() => setTheme(opt.key)}
            role="radio"
            aria-checked={active}
            aria-label={`Switch to ${opt.label} theme — ${opt.hint}`}
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-medium transition-all ${
              active
                ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] shadow-sm border border-[var(--accent-border)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--hover-bg)]'
            }`}
            title={`${opt.label} — ${opt.hint}`}
          >
            <span className="opacity-90">{opt.icon}</span>
            <span className="hidden sm:inline">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Compact inline toggle for Sidebar */
export function SidebarThemeToggle() {
  const { theme, cycleTheme } = useTheme();
  const labels: Record<Theme, string> = { light: 'Light', dark: 'Dark', vortex: 'Vortex', system: 'System' };
  const label = labels[theme];
  return (
    <button
      onClick={cycleTheme}
      className="flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-xs transition hover:brightness-110"
      style={{ background: 'var(--glass-bg)', borderColor: 'var(--border-glass)', color: 'var(--text-muted)' }}
      aria-label={`Theme: ${label} — click to cycle`}
      title={`Theme: ${label} — click to cycle Light → Dark → Vortex → System (default)`}
    >
      <span className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--surface)] border border-[var(--border-glass)]">
          {theme === 'light' ? <IconSun size={12} /> : theme === 'dark' ? <IconMoon size={12} /> : theme === 'vortex' ? <IconVortex size={12} /> : <IconMonitor size={12} />}
        </span>
        <span className="font-medium tracking-wide">Theme</span>
      </span>
      <span
        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest"
        style={{ borderColor: 'var(--border-glass)', background: 'var(--surface)', color: 'var(--text-secondary)' }}
      >
        {label}
      </span>
    </button>
  );
}
