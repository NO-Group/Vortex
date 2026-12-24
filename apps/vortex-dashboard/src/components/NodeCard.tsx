import type { ReactNode } from 'react';
import { GlassCard, StatusDot } from './Glass.js';

export interface NodeMetric {
  label: string;
  value: string;
}

/**
 * Microservice "Node" Card — professional, eye-friendly, theme-aware.
 */
export function NodeCard({
  name,
  endpoint,
  status,
  metrics,
  icon,
  accent,
  footer,
}: {
  name: string;
  endpoint: string;
  status: 'live' | 'warn' | 'off';
  metrics: NodeMetric[];
  icon: ReactNode;
  accent: string;
  footer?: ReactNode;
}) {
  return (
    <GlassCard className="glass-hover p-5">
      <div className="flex items-start justify-between">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-[12px]"
          style={{
            background: `${accent}14`,
            border: `1px solid ${accent}2a`,
            color: accent,
          }}
        >
          {icon}
        </div>
        <div className="flex items-center gap-2">
          <StatusDot status={status} />
          <span className="text-[11px] font-medium uppercase tracking-widest" style={{ color: 'var(--text-faint)' }}>
            {status === 'live' ? 'online' : status === 'warn' ? 'degraded' : 'offline'}
          </span>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{name}</div>
        <div className="mt-1 font-mono text-[11px]" style={{ color: 'var(--text-faint)' }}>{endpoint}</div>
      </div>

      <div className="mt-4 space-y-2.5">
        {metrics.map((m) => (
          <div key={m.label} className="flex items-baseline justify-between gap-3">
            <span className="text-[12px] font-medium" style={{ color: 'var(--text-muted)' }}>{m.label}</span>
            <span className="font-mono text-[12px] font-medium truncate text-right" style={{ color: 'var(--text-primary)' }}>{m.value}</span>
          </div>
        ))}
      </div>

      {footer && <div className="mt-4">{footer}</div>}
    </GlassCard>
  );
}

/** Animated throughput bar — softer for eyes. */
export function LoadBar({ color, delay = 0 }: { color: string; delay?: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--skeleton)' }}>
      <div
        className="h-full rounded-full"
        style={{
          width: '42%',
          background: `linear-gradient(90deg, ${color}, ${color}88)`,
          animation: 'glow-breathe 3.2s ease-in-out infinite',
          animationDelay: `${delay}s`,
        }}
      />
    </div>
  );
}
