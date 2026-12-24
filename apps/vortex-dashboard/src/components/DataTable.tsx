import { formatDateTime } from '../lib/format.js';

/**
 * Data grid for query results — crisp, accessible, theme-aware.
 * Dense data stays legible without glass bleed.
 */
export function DataTable({
  rows,
  onDelete,
}: {
  rows: Record<string, unknown>[];
  onDelete?: (row: Record<string, unknown>) => void;
}) {
  if (rows.length === 0) {
    return (
      <div
        className="rounded-xl border border-dashed px-6 py-10 text-center text-sm"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          color: 'var(--text-muted)',
        }}
      >
        No rows — adjust filters or insert a row
      </div>
    );
  }

  const columns = Object.keys(rows[0]!);

  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return '∅';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };

  return (
    <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--stroke)' }}>
      <div className="max-h-[520px] overflow-auto min-w-full">
        <table className="data-table min-w-[560px]">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col}>{col}</th>
              ))}
              {onDelete && <th aria-label="actions" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                {columns.map((col) => {
                  const value = row[col];
                  const isTime = /(_at|timestamp)$/i.test(col) && typeof value === 'string';
                  return (
                    <td key={col} title={cell(value)}>
                      {isTime ? formatDateTime(value as string) : cell(value)}
                    </td>
                  );
                })}
                {onDelete && (
                  <td className="w-10">
                    <button
                      onClick={() => onDelete(row)}
                      className="rounded-md px-2 py-1 text-xs font-medium transition"
                      style={{ color: 'var(--text-faint)' }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'color-mix(in srgb, var(--danger) 10%, transparent)';
                        e.currentTarget.style.color = 'var(--danger)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                        e.currentTarget.style.color = 'var(--text-faint)';
                      }}
                      title="Delete row"
                      aria-label="Delete row"
                    >
                      ✕
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
