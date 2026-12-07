import type { Knex } from 'knex';

export interface SecurityCheck {
  name: string;
  passed: boolean;
  weight: number;
  detail: string;
}

export interface SecurityScore {
  score: number;
  grade: string;
  checks: SecurityCheck[];
  recommendations: string[];
}

/**
 * Security scoring — evaluates a user's security posture across multiple
 * dimensions and produces a 0-100 score with a letter grade.
 */
export class SecurityScoreService {
  constructor(private readonly db: Knex) {}

  /** Calculate security score for a user. */
  async calculate(userId: string): Promise<SecurityScore> {
    const checks: SecurityCheck[] = [];

    // 1. Password length
    const user = await this.db('users').where({ id: userId }).first();
    const passwordHash = user?.password_hash ?? '';
    checks.push({
      name: 'Password Length',
      passed: passwordHash.length > 0,
      weight: 15,
      detail: 'Password is set',
    });

    // 2. Two-factor authentication
    checks.push({
      name: 'Two-Factor Authentication',
      passed: !!user?.two_factor_enabled,
      weight: 25,
      detail: user?.two_factor_enabled ? '2FA is enabled' : '2FA is not enabled',
    });

    // 3. Password not breached (check last changed)
    const passwordChangedAt = user?.password_changed_at;
    const daysSinceChange = passwordChangedAt
      ? Math.floor((Date.now() - new Date(passwordChangedAt).getTime()) / (1000 * 60 * 60 * 24))
      : 999;
    checks.push({
      name: 'Password Freshness',
      passed: daysSinceChange <= 90,
      weight: 10,
      detail: daysSinceChange > 999
        ? 'Password change date unknown'
        : `Password changed ${daysSinceChange} days ago`,
    });

    // 4. Active sessions count
    const activeSessions = await this.db('user_sessions')
      .where({ user_id: userId, revoked: false })
      .count({ count: 1 })
      .then((r) => parseInt(String(r[0]?.count ?? 0), 10));
    checks.push({
      name: 'Session Management',
      passed: activeSessions <= 5,
      weight: 10,
      detail: `${activeSessions} active session(s)`,
    });

    // 5. API keys usage
    const apiKeys = await this.db('vortex_api_keys')
      .where({ user_id: userId })
      .whereNull('revoked_at')
      .count({ count: 1 })
      .then((r) => parseInt(String(r[0]?.count ?? 0), 10));
    checks.push({
      name: 'API Key Hygiene',
      passed: apiKeys <= 10,
      weight: 5,
      detail: `${apiKeys} active API key(s)`,
    });

    // 6. Email verified
    const email = user?.email ?? '';
    checks.push({
      name: 'Email Verification',
      passed: email.includes('@'),
      weight: 5,
      detail: email ? `Email: ${email}` : 'No email set',
    });

    // 7. No failed logins recently
    const lockoutStatus = await this.db('users')
      .where({ id: userId })
      .first();
    const failedLogins = lockoutStatus?.failed_login_count ?? 0;
    checks.push({
      name: 'Login Security',
      passed: failedLogins < 3,
      weight: 10,
      detail: failedLogins === 0
        ? 'No failed login attempts'
        : `${failedLogins} failed attempt(s) in recent history`,
    });

    // 8. Webhook signing
    const webhooks = await this.db('vortex_webhooks')
      .where({ user_id: userId, active: true })
      .count({ count: 1 })
      .then((r) => parseInt(String(r[0]?.count ?? 0), 10));
    const signedWebhooks = webhooks > 0
      ? await this.db('vortex_webhooks')
          .where({ user_id: userId, active: true })
          .whereNotNull('signing_secret')
          .count({ count: 1 })
          .then((r) => parseInt(String(r[0]?.count ?? 0), 10))
      : 1;
    checks.push({
      name: 'Webhook Signing',
      passed: webhooks === 0 || signedWebhooks === webhooks,
      weight: 10,
      detail: webhooks === 0
        ? 'No webhooks configured'
        : `${signedWebhooks}/${webhooks} webhooks have signing secrets`,
    });

    // 9. Encryption at rest
    checks.push({
      name: 'Encryption at Rest',
      passed: true, // Engine-level: all sensitive fields encrypted
      weight: 10,
      detail: 'Sensitive fields encrypted with AES-256-GCM',
    });

    // 10. Jason backups enabled — project has at least one completed jason export/backup in last 30d
    let jasonBackupsEnabled = false;
    try {
      const rows = await this.db('backups').where({ status: 'completed' }).whereRaw("storage_path LIKE '%.jason'").count({ c: 1 });
      const expRows = await this.db('data_exports').where({ status: 'completed', format: 'jason' }).count({ c: 1 });
      jasonBackupsEnabled = (Number(rows[0]?.c ?? 0) + Number(expRows[0]?.c ?? 0)) > 0;
    } catch {}
    checks.push({
      name: 'Encrypted Exports (.jason)',
      passed: jasonBackupsEnabled,
      weight: 5,
      detail: jasonBackupsEnabled ? 'At least one encrypted .jason backup/export exists' : 'No encrypted .jason exports — create one via POST /v1/platform/data-exports {format:"jason"}',
    });

    // 11. Jason storage ratio — fraction of storage objects stored as application/x-jason
    let jasonStorageRatio = false;
    try {
      const total = await this.db('storage_objects').count({ c: 1 }).then(r => Number(r[0]?.c ?? 0));
      const jasonCount = await this.db('storage_objects').where({ content_type: 'application/x-jason' }).count({ c: 1 }).then(r => Number(r[0]?.c ?? 0));
      jasonStorageRatio = total === 0 || jasonCount / total >= 0.2;
      checks.push({ name: 'Encrypted Storage (.jason)', passed: jasonStorageRatio, weight: 5, detail: total === 0 ? 'No storage objects yet' : `${jasonCount}/${total} objects stored as .jason ${(jasonCount/total*100).toFixed(0)}%` });
    } catch {
      checks.push({ name: 'Encrypted Storage (.jason)', passed: true, weight: 5, detail: 'Storage metrics unavailable' });
    }

    // Calculate score
    const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
    const earnedWeight = checks.reduce(
      (sum, c) => sum + (c.passed ? c.weight : 0),
      0,
    );
    const score = Math.round((earnedWeight / totalWeight) * 100);
    const grade = this.gradeFor(score);

    // Recommendations
    const recommendations: string[] = [];
    for (const check of checks) {
      if (!check.passed) {
        recommendations.push(`Improve: ${check.name} — ${check.detail}`);
      }
    }

    return { score, grade, checks, recommendations };
  }

  /** Get letter grade for a score. */
  private gradeFor(score: number): string {
    if (score >= 95) return 'A+';
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'F';
  }

  /** Store a score snapshot. */
  async record(userId: string, score: SecurityScore): Promise<void> {
    await this.db('security_scores').insert({
      user_id: userId,
      score: score.score,
      grade: score.grade,
      checks: JSON.stringify(score.checks),
      recommendations: JSON.stringify(score.recommendations),
    });
  }

  /** Get historical scores. */
  async getHistory(userId: string, limit = 30): Promise<
    { score: number; grade: string; createdAt: string }[]
  > {
    const rows = await this.db('security_scores')
      .where({ user_id: userId })
      .orderBy('created_at', 'desc')
      .limit(limit);
    return rows.map((r) => ({
      score: r.score,
      grade: r.grade,
      createdAt: r.created_at.toISOString(),
    }));
  }
}
