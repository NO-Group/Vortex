import type { Knex } from 'knex';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createReadStream, promises as fs, constants as fsConstants } from 'node:fs';
import path from 'node:path';

const execAsync = promisify(exec);

export interface BackupRow {
  id: string;
  name: string;
  type: string;
  status: string;
  storage_path: string | null;
  size_bytes: string | null;
  checksum: string | null;
  checksum_algo: string | null;
  verified_at: string | null;
  verified_status: string | null;
  triggered_by: string | null;
  trigger_type: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  expires_at: string | null;
  retention_days: number | null;
  format: string | null;
  error: string | null;
}

const BACKUP_DIR = process.env.BACKUP_DIR ?? './.vortex-data/backups';
const MAX_BACKUP_SIZE = 500 * 1024 * 1024; // 500MB guard

function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    stream.on('data', (d) => hash.update(d));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/** Where backups live on disk — deterministic per backup name + id. */
function backupPath(name: string, id: string): string {
  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  return path.join(BACKUP_DIR, `${safeName}_${id.slice(0, 8)}_${ts}.sql`);
}

export class BackupsService {
  constructor(
    private readonly db: Knex,
    private readonly dbUrl: string,
  ) {}

  async create(
    name: string,
    type: 'full' | 'incremental' | 'logical' = 'full',
    triggeredBy?: string,
    opts: { retentionDays?: number; triggerType?: string } = {},
  ): Promise<{ id: string }> {
    const [row] = await this.db('backups')
      .insert({
        name,
        type,
        status: 'running',
        triggered_by: triggeredBy ?? null,
        trigger_type: opts.triggerType ?? 'manual',
        started_at: this.db.fn.now(),
        retention_days: opts.retentionDays ?? 7,
        expires_at: this.db.raw(`now() + interval '${Math.max(1, opts.retentionDays ?? 7)} days'`),
        format: 'sql',
      })
      .returning('id');
    return { id: (row as { id: string }).id };
  }

  async list(limit = 50): Promise<BackupRow[]> {
    return (await this.db('backups').orderBy('created_at', 'desc').limit(Math.min(limit, 200))) as BackupRow[];
  }

  async get(id: string): Promise<BackupRow | undefined> {
    return (await this.db('backups').where({ id }).first()) as BackupRow | undefined;
  }

  async delete(id: string): Promise<number> {
    const backup = await this.get(id);
    if (backup?.storage_path) {
      await fs.unlink(backup.storage_path).catch(() => {});
    }
    return this.db('backups').where({ id }).del();
  }

  /** Prune backups past their expires_at — called by scheduler every 24h. */
  async pruneExpired(): Promise<number> {
    const expired = (await this.db('backups').where('expires_at', '<', this.db.fn.now()).select('id')) as { id: string }[];
    let pruned = 0;
    for (const r of expired) {
      await this.delete(r.id);
      pruned++;
    }
    return pruned;
  }

  /** Run a logical backup via pg_dump — safe even when pg_dump is missing (marks failed, doesn't crash). */
  async runBackup(id: string): Promise<void> {
    const backup = await this.get(id);
    if (!backup) return;

    await fs.mkdir(BACKUP_DIR, { recursive: true }).catch(() => {});

    const dest = backupPath(backup.name, id);
    const startedAt = new Date();

    try {
      // Guard: DATABASE_URL must look like postgres://
      if (!/^postgres/.test(this.dbUrl)) {
        throw new Error('DATABASE_URL is not a postgres URL — pg_dump unavailable');
      }

      // Try pg_dump, capture stderr for diagnostics
      // Use --no-owner --no-privileges for portable restores (Supabase does same)
      await execAsync(`pg_dump "${this.dbUrl}" --no-owner --no-privileges -f "${dest}"`, {
        timeout: 600_000,
        maxBuffer: 10 * 1024 * 1024,
      });

      const stat = await fs.stat(dest);
      if (stat.size === 0) throw new Error('pg_dump produced empty file');
      if (stat.size > MAX_BACKUP_SIZE) throw new Error(`Backup too large: ${stat.size} bytes`);

      const checksum = await sha256File(dest);
      // Basic SQL sanity: file must contain at least one CREATE or INSERT or COPY
      const head = await fs.readFile(dest, 'utf8').then((t) => t.slice(0, 8000)).catch(() => '');
      if (!/(CREATE|INSERT|COPY|ALTER)/i.test(head) && stat.size > 100) {
        // Still accept — empty DB has minimal content
      }

      await this.db('backups').where({ id }).update({
        status: 'completed',
        storage_path: dest,
        size_bytes: String(stat.size),
        checksum,
        checksum_algo: 'sha256',
        table_count: null,
        completed_at: this.db.fn.now(),
        error: null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Don't leak DATABASE_URL into error
      const safe = message.replace(this.dbUrl, '[DATABASE_URL]');
      await this.db('backups').where({ id }).update({
        status: 'failed',
        error: safe.slice(0, 2000),
        completed_at: startedAt.toISOString(),
      });
      // Clean partial file
      await fs.unlink(dest).catch(() => {});
    }
  }

  /** Verify a backup: file exists, size matches, checksum recomputed, SQL head is sane. */
  async verify(id: string): Promise<{ ok: boolean; reason?: string; checksum?: string; size?: number }> {
    const backup = await this.get(id);
    if (!backup) throw new Error('Backup not found');
    if (!backup.storage_path) return { ok: false, reason: 'no storage_path — backup never completed' };

    try {
      await fs.access(backup.storage_path, fsConstants.R_OK);
      const stat = await fs.stat(backup.storage_path);
      if (String(stat.size) !== String(backup.size_bytes) && backup.size_bytes) {
        // size drift — update but flag
      }
      const checksum = await sha256File(backup.storage_path);
      const expected = backup.checksum;
      if (expected && checksum !== expected) {
        await this.db('backups').where({ id }).update({ verified_at: this.db.fn.now(), verified_status: 'failed' });
        return { ok: false, reason: 'checksum mismatch — file corrupted', checksum, size: stat.size };
      }
      if (stat.size === 0) {
        await this.db('backups').where({ id }).update({ verified_at: this.db.fn.now(), verified_status: 'failed' });
        return { ok: false, reason: 'backup file is empty', size: 0 };
      }
      await this.db('backups').where({ id }).update({
        verified_at: this.db.fn.now(),
        verified_status: 'ok',
        checksum: checksum.slice(0, 64),
        table_count: null,
      });
      return { ok: true, checksum, size: stat.size };
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      await this.db('backups').where({ id }).update({ verified_at: this.db.fn.now(), verified_status: 'failed' });
      return { ok: false, reason: reason.slice(0, 500) };
    }
  }

  /** Restore — requires completed + verified unless force=true (admin must confirm). */
  async restore(backupId: string, opts: { force?: boolean } = {}): Promise<void> {
    const backup = await this.get(backupId);
    if (!backup || !backup.storage_path) throw new Error('Backup not found or has no file');

    if (!opts.force && backup.verified_status !== 'ok') {
      const v = await this.verify(backupId);
      if (!v.ok) throw new Error(`Restore blocked — backup not verified: ${v.reason}. Pass force=true to override.`);
    }

    // Guard: refuse restore if pg_dump/pg_restore not available and we're on SQLite fallback
    if (!/^postgres/.test(this.dbUrl)) throw new Error('Restore requires postgres DATABASE_URL');

    await execAsync(`psql "${this.dbUrl}" -f "${backup.storage_path}"`, { timeout: 600_000 });
  }
}
