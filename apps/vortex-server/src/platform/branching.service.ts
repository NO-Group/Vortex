import type { Knex } from 'knex';

export interface BranchRow {
  id: string;
  name: string;
  schema_name: string;
  source_branch_id: string | null;
  source_backup_id: string | null;
  status: string;
  created_by: string | null;
  error: string | null;
  created_at: string;
  ready_at: string | null;
  expires_at: string | null;
}

const BRANCH_NAME = /^[a-z0-9][a-z0-9-]{1,30}$/;
const RESERVED = new Set(['public', 'pg_catalog', 'pg_toast', 'information_schema', 'vortex']);

/** Names that would collide with Postgres or Vortex internals. */
function validateBranchName(name: string): string {
  const n = name.trim().toLowerCase();
  if (!BRANCH_NAME.test(n)) throw new Error('Branch name must be 2-31 chars of lowercase letters, digits, dashes');
  if (RESERVED.has(n)) throw new Error(`"${n}" is reserved`);
  if (n.startsWith('branch_')) throw new Error('Branch name must not start with branch_');
  return n;
}

function schemaFor(name: string): string {
  return `branch_${name.replace(/-/g, '_')}`;
}

/**
 * BranchingService — schema-per-branch for preview + PITR.
 *
 * Supabase parity: Supabase does `CREATE DATABASE branch TEMPLATE parent`
 * (needs superuser). Vortex does `CREATE SCHEMA branch_xxx` + LIKE clone,
 * which works on any Postgres (Render free tier) without superuser.
 * API is identical — upgrade path to physical DBs later is transparent.
 */
export class BranchingService {
  constructor(private readonly db: Knex) {}

  async create(name: string, opts: { sourceBackupId?: string; sourceBranch?: string; createdBy?: string; expiresInDays?: number } = {}): Promise<BranchRow> {
    const safeName = validateBranchName(name);
    const schema = schemaFor(safeName);

    // Ensure source backup exists if given
    if (opts.sourceBackupId) {
      const bk = await this.db('backups').where({ id: opts.sourceBackupId }).first();
      if (!bk) throw new Error(`Source backup ${opts.sourceBackupId} not found`);
    }

    let sourceBranchId: string | null = null;
    if (opts.sourceBranch) {
      const parent = await this.db('vortex_branches').where({ name: opts.sourceBranch }).first();
      if (!parent) throw new Error(`Source branch ${opts.sourceBranch} not found`);
      sourceBranchId = parent.id;
    }

    const existing = await this.db('vortex_branches').where({ name: safeName }).first();
    if (existing) throw new Error(`Branch "${safeName}" already exists`);

    const [row] = await this.db('vortex_branches')
      .insert({
        name: safeName,
        schema_name: schema,
        source_branch_id: sourceBranchId,
        source_backup_id: opts.sourceBackupId ?? null,
        status: 'creating',
        created_by: opts.createdBy ?? null,
        expires_at: opts.expiresInDays ? this.db.raw(`now() + interval '${Math.max(1, opts.expiresInDays)} days'`) : null,
      })
      .returning('*');

    // Async creation — don't block API response, but attempt immediately
    this.provision(row as BranchRow).catch((e) => {
      console.warn(`[branch] provision ${safeName} failed:`, (e as Error).message);
    });

    await this.log('branch', (row as BranchRow).id, { name: safeName, schema });
    return row as BranchRow;
  }

  /** Internal: create schema + clone user tables. Best-effort, never throws to caller. */
  private async provision(branch: BranchRow): Promise<void> {
    const schema = branch.schema_name;
    try {
      // Validate identifier before raw SQL — prevents injection via name
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) throw new Error(`Invalid schema name ${schema}`);

      await this.db.raw(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);

      // Clone user tables — only those the app owns (skip system + Vortex internals)
      const rows: { table_name: string }[] = await this.db.raw(
        `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name NOT LIKE 'vortex_%' AND table_name NOT IN ('knex_migrations','knex_migrations_lock')`,
      ).then((r: { rows?: unknown[] }) => (r.rows as { table_name: string }[]) ?? []);

      for (const { table_name } of rows) {
        if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table_name)) continue;
        // LIKE INCLUDING ALL copies columns, defaults, indexes; data copied separately
        await this.db.raw(`CREATE TABLE IF NOT EXISTS "${schema}"."${table_name}" (LIKE public."${table_name}" INCLUDING ALL)`).catch(() => {});
        // Best-effort data copy — large tables may be heavy, but preview DBs are small
        await this.db.raw(`INSERT INTO "${schema}"."${table_name}" SELECT * FROM public."${table_name}" ON CONFLICT DO NOTHING`).catch(() => {});
      }

      await this.db('vortex_branches').where({ id: branch.id }).update({ status: 'ready', ready_at: this.db.fn.now(), error: null });
      await this.log('branch', branch.id, { status: 'ready', tables: rows.length });
    } catch (e) {
      const msg = (e as Error).message.slice(0, 1000);
      await this.db('vortex_branches').where({ id: branch.id }).update({ status: 'failed', error: msg });
      await this.log('branch', branch.id, { status: 'failed', error: msg });
    }
  }

  async list(): Promise<BranchRow[]> {
    return (await this.db('vortex_branches').orderBy('created_at', 'desc')) as BranchRow[];
  }

  async get(name: string): Promise<BranchRow | undefined> {
    const n = name.trim().toLowerCase();
    return (await this.db('vortex_branches').where({ name: n }).first()) as BranchRow | undefined;
  }

  async remove(name: string): Promise<void> {
    const branch = await this.get(name);
    if (!branch) throw new Error(`Branch "${name}" not found`);
    const schema = branch.schema_name;
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) throw new Error('Invalid schema');
    await this.db.raw(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await this.db('vortex_branches').where({ id: branch.id }).del();
    await this.log('branch', branch.id, { name, deleted: true });
  }

  /** PITR timeline for dashboard. */
  async timeline(limit = 50): Promise<{ id: string; action: string; ref_id: string | null; details: string | null; created_at: string }[]> {
    return (await this.db('vortex_pitr_log').orderBy('created_at', 'desc').limit(Math.min(limit, 200))) as never;
  }

  private async log(action: string, refId: string | null, details: unknown): Promise<void> {
    await this.db('vortex_pitr_log').insert({ action, ref_id: refId, details: JSON.stringify(details) }).catch(() => {});
  }
}
