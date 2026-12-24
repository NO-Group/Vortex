import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../../lib/api.js';
import {
  Banner,
  GlassButton,
  GlassTextArea,
  GradientButton,
  Skeleton,
} from '../../components/Glass.js';
import { DataTable } from '../../components/DataTable.js';

/**
 * Config-driven CRUD panel for platform capability areas.
 *
 * Most `/v1/platform/*` areas share the same shape: list (GET), create
 * (POST), delete (DELETE /:id). This panel renders all three from a
 * declarative config so every area gets a usable console without a
 * bespoke page per area.
 */

export interface FieldDef {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'textarea' | 'json' | 'checkbox';
  placeholder?: string;
  options?: string[];
  required?: boolean;
  defaultValue?: string;
}

export interface PanelConfig {
  title: string;
  subtitle: string;
  /** GET endpoint returning `{ [listKey]: rows[] }` or `rows[]` directly. */
  listPath: string;
  listKey?: string;
  /** POST endpoint for creation (omit for read-only panels). */
  createPath?: string;
  createFields?: FieldDef[];
  createLabel?: string;
  /** Build the DELETE URL for a row (omit for no-delete panels). */
  deletePath?: (row: Record<string, unknown>) => string;
  /** Row field used in the delete confirmation prompt. */
  idField?: string;
}

type Row = Record<string, unknown>;

function extractRows(body: unknown, listKey?: string): Row[] {
  if (Array.isArray(body)) return body as Row[];
  if (body && typeof body === 'object') {
    if (listKey && Array.isArray((body as Record<string, unknown>)[listKey])) {
      return (body as Record<string, unknown>)[listKey] as Row[];
    }
    // Single-object response (e.g. stats) — show as one row.
    return [body as Row];
  }
  return [];
}

export function PlatformPanel({ config }: { config: PanelConfig }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const body = await api.get<unknown>(config.listPath);
      setRows(extractRows(body, config.listKey));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [config.listPath, config.listKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (name: string, value: string) => setValues((v) => ({ ...v, [name]: value }));

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!config.createPath) return;
    const payload: Record<string, unknown> = {};
    for (const field of config.createFields ?? []) {
      const raw = (values[field.name] ?? '').trim();
      if (field.type === 'checkbox') {
        payload[field.name] = checked[field.name] ?? false;
        continue;
      }
      if (raw === '') {
        if (field.required) {
          setError(`${field.label} is required`);
          return;
        }
        continue;
      }
      if (field.type === 'number') {
        payload[field.name] = Number(raw);
      } else if (field.type === 'json') {
        try {
          payload[field.name] = JSON.parse(raw);
        } catch {
          setError(`${field.label} must be valid JSON`);
          return;
        }
      } else {
        payload[field.name] = raw;
      }
    }
    setBusy(true);
    try {
      await api.post(config.createPath, payload);
      setValues({});
      setNotice(`${config.title} created.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (row: Row) => {
    if (!config.deletePath) return;
    const label = config.idField ? String(row[config.idField] ?? 'this item') : 'this item';
    if (!confirm(`Delete ${label}? This cannot be undone.`)) return;
    try {
      await api.del(config.deletePath(row));
      setNotice(`${label} deleted.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
        <div>
          <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)' }}>{config.title}</h2>
          <p style={{ fontSize: '13px', color: '#94a3b8', marginTop: '2px' }}>{config.subtitle}</p>
        </div>
        <GlassButton onClick={() => void load()}>↻ Refresh</GlassButton>
      </div>

      {error && <Banner tone="error">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      {config.createPath && config.createFields && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl">
          <h3 style={{ margin: '0 0 12px', fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>
            {config.createLabel ?? `New ${config.title}`}
          </h3>
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {config.createFields.map((field) => (
              <div key={field.name}>
                <label style={{ fontSize: '12px', color: '#9ca3af', display: 'block', marginBottom: '6px' }}>
                  {field.label}
                </label>
                {field.type === 'select' ? (
                  <select
                    value={values[field.name] ?? field.defaultValue ?? ''}
                    onChange={(e: ChangeEvent<HTMLSelectElement>) => set(field.name, e.target.value)}
                    style={{
                      width: '100%', padding: '8px 12px', borderRadius: '8px',
                      background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.1)',
                      color: 'var(--text-primary)', fontSize: '13px',
                    }}
                  >
                    <option value="">—</option>
                    {(field.options ?? []).map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ) : field.type === 'textarea' || field.type === 'json' ? (
                  <GlassTextArea
                    value={values[field.name] ?? ''}
                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => set(field.name, e.target.value)}
                    placeholder={field.placeholder}
                    rows={3}
                  />
                ) : field.type === 'checkbox' ? (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#e2e8f0' }}>
                    <input
                      type="checkbox"
                      checked={checked[field.name] ?? false}
                      onChange={(e) => setChecked((c) => ({ ...c, [field.name]: e.target.checked }))}
                    />
                    {field.label}
                  </label>
                ) : (
                  <input className="input-vortex w-full px-3 py-2 text-sm"
                    type={field.type === 'number' ? 'number' : 'text'}
                    value={values[field.name] ?? ''}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => set(field.name, e.target.value)}
                    placeholder={field.placeholder}
                  />
                )}
              </div>
            ))}
            <div>
              <GradientButton type="submit" disabled={busy}>
                {busy ? 'Creating…' : 'Create'}
              </GradientButton>
            </div>
          </form>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-40" />
      ) : (
        <DataTable rows={rows} onDelete={config.deletePath ? handleDelete : undefined} />
      )}
    </div>
  );
}
