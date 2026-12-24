import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';

/** Frosted structural panel — canonical card shell. Use p-6 for sections, p-5 for dense. */
export function GlassCard({
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`glass ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div
      className="rounded-2xl border px-6 py-10 text-center"
      style={{
        background: 'var(--glass-bg)',
        borderColor: 'var(--glass-border)',
        borderStyle: 'dashed',
      }}
    >
      <div className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>{title}</div>
      {hint && <div className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{hint}</div>}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="section-label">{children}</div>;
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>{children}</span>;
}

export function FormGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>;
}

export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code
      className="rounded px-1.5 py-0.5 font-mono text-[11px]"
      style={{ background: 'var(--skeleton)', color: 'var(--text-secondary)', border: '1px solid var(--glass-border)' }}
    >
      {children}
    </code>
  );
}

/** Primary kinetic CTA — softer gradient for eyes. */
export function GradientButton({
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`btn-kinetic px-5 py-2.5 text-sm ${className}`} {...rest}>
      {children}
    </button>
  );
}

/** Secondary glass button. */
export function GlassButton({
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`btn-glass px-4 py-2 text-sm ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function StatusDot({ status }: { status: 'live' | 'warn' | 'off' }) {
  return <span className={`status-dot status-${status}`} />;
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function Chip({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'cyan' | 'green' | 'coral' | 'blue' }) {
  const tones: Record<string, string> = {
    default: 'border-[var(--glass-border)] bg-[var(--glass-bg)] text-[var(--text-muted)]',
    cyan: 'border-sky-300/30 bg-sky-500/10 text-sky-600 dark:text-sky-300 dark:bg-sky-500/15 dark:border-sky-400/20',
    green: 'border-emerald-300/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-400/20',
    coral: 'border-rose-300/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 dark:bg-rose-500/15 dark:border-rose-400/20',
    blue: 'border-indigo-300/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 dark:bg-indigo-500/15 dark:border-indigo-400/20',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-medium tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** Section heading with gradient accent word. */
export function PageTitle({
  title,
  accent,
  subtitle,
}: {
  title: string;
  accent?: string;
  subtitle: string;
}) {
  return (
    <div>
      <h1 className="text-[22px] font-semibold tracking-tight leading-tight" style={{ color: 'var(--text-primary)' }}>
        {title}{' '}
        {accent && <span className="gradient-text">{accent}</span>}
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{subtitle}</p>
    </div>
  );
}

/** Error / info / success banner — theme-aware, softer. */
export function Banner({ tone, children }: { tone: 'error' | 'info' | 'ok'; children: ReactNode }) {
  const tones: Record<string, React.CSSProperties> = {
    error: { background: 'color-mix(in srgb, var(--danger) 8%, var(--surface))', borderColor: 'color-mix(in srgb, var(--danger) 22%, transparent)', color: 'var(--danger)' },
    info: { background: 'var(--accent-bg)', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' },
    ok: { background: 'color-mix(in srgb, var(--success) 8%, var(--surface))', borderColor: 'color-mix(in srgb, var(--success) 22%, transparent)', color: 'var(--success)' },
  };
  return (
    <div className="rounded-xl border px-4 py-3 text-sm leading-relaxed" style={tones[tone]} role="alert">
      {children}
    </div>
  );
}

/** Frosted text input — canonical. */
export function GlassInput({
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`input-vortex w-full rounded-lg px-3 py-2.5 text-sm ${className}`}
      {...rest}
    />
  );
}

export function GlassSelect({
  className = '',
  children,
  ...rest
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`input-vortex w-full rounded-lg px-3 py-2.5 text-sm ${className}`} {...rest}>
      {children}
    </select>
  );
}

/** Frosted textarea. */
export function GlassTextArea({
  className = '',
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`input-vortex w-full rounded-lg px-3 py-2.5 font-mono text-[13px] leading-relaxed ${className}`}
      {...rest}
    />
  );
}
