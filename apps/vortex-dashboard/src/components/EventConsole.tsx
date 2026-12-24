import { useEffect, useRef, useState } from 'react';
import type { TableEvent } from '../lib/api.js';
import { formatTime } from '../lib/format.js';

const actionColor: Record<TableEvent['action'], string> = {
  INSERT: 'text-emerald-600 dark:text-emerald-400',
  UPDATE: 'text-sky-600 dark:text-sky-300',
  DELETE: 'text-rose-600 dark:text-rose-300',
};

const actionBg: Record<TableEvent['action'], string> = {
  INSERT: 'bg-emerald-500/10 border-emerald-500/20 dark:bg-emerald-500/15 dark:border-emerald-500/30',
  UPDATE: 'bg-sky-500/10 border-sky-500/20 dark:bg-sky-500/15 dark:border-sky-500/30',
  DELETE: 'bg-rose-500/10 border-rose-500/20 dark:bg-rose-500/15 dark:border-rose-500/30',
};

/**
 * Live Stream Engine Console — theme-aware, eye-friendly.
 */
export function EventConsole({
  events,
  latencyMs,
  onClear,
}: {
  events: TableEvent[];
  latencyMs: number | null;
  onClear: () => void;
}) {
  const [paused, setPaused] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!paused) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events, paused]);

  return (
    <div className="glass flex h-full flex-col p-4">
      <div className="flex items-center justify-between px-1 pb-3">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--text-muted)' }}>
            engine stream
          </span>
          {latencyMs !== null && (
            <span className="rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--success)' }}>
              {latencyMs}ms
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setPaused((p) => !p)}
            className="rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--stroke)',
              color: 'var(--text-muted)',
            }}
          >
            {paused ? '▶ resume' : '⏸ pause'}
          </button>
          <button
            onClick={onClear}
            className="rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition hover:opacity-80"
            style={{
              background: 'var(--surface)',
              borderColor: 'var(--stroke)',
              color: 'var(--text-muted)',
            }}
          >
            clear
          </button>
        </div>
      </div>

      <div className="console-core flex-1 overflow-y-auto p-3 font-mono text-[12px] leading-relaxed">
        {events.length === 0 ? (
          <div className="flex h-full items-center justify-center py-8" style={{ color: 'var(--text-faint)' }}>
            <span className="text-center">
              awaiting database events…
              <br />
              <span className="text-[11px] opacity-70">subscribe to a channel and mutate a table</span>
            </span>
          </div>
        ) : (
          events.map((evt, i) => (
            <div
              key={`${evt.id}-${i}`}
              className="animate-fade-in flex items-start gap-2 border-b py-2 last:border-0"
              style={{ borderColor: 'var(--stroke)' }}
            >
              <span style={{ color: 'var(--text-faint)' }}>{formatTime(evt.timestamp)}</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider ${actionBg[evt.action]} ${actionColor[evt.action]}`}
              >
                {evt.action}
              </span>
              <span style={{ color: 'var(--text-muted)' }}>{evt.table}</span>
              <span className="flex-1 truncate" style={{ color: 'var(--text-secondary)' }}>
                {JSON.stringify(evt.rows)}
              </span>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
