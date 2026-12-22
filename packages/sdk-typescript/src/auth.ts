import type { HttpClient } from './http.js';
import type {
  AuthSession, AuthUser, SignupInput, LoginInput, MagicLinkResult,
  TwoFactorChallenge, TwoFactorSetupResult,
  NotificationDevice, Notification,
} from './types.js';

/**
 * Vortex Auth — signup, login, magic links, password reset, session.
 *
 * The SDK manages the token: after signup/login/magic-verify, the token
 * is stored in the HTTP client and attached to all subsequent requests.
 * Call `signOut()` to clear it.
 */
export class Auth {
  constructor(private readonly http: HttpClient) {}

  /** Sign up a new account. Returns a session with a JWT. */
  async signup(input: SignupInput): Promise<AuthSession> {
    const session = await this.http.request<AuthSession>('/v1/auth/signup', {
      method: 'POST',
      body: input,
    });
    this.http.setToken(session.token);
    return session;
  }

  /** Log in with email + password. */
  async login(input: LoginInput): Promise<AuthSession | TwoFactorChallenge> {
    const session = await this.http.request<AuthSession | TwoFactorChallenge>('/v1/auth/login', {
      method: 'POST',
      body: input,
    });
    if (!('twoFactorRequired' in session)) {
      this.http.setToken(session.token);
    }
    return session;
  }

  /** Get the current user from the token. */
  async me(): Promise<AuthUser> {
    const { user } = await this.http.request<{ user: AuthUser }>('/v1/auth/me');
    return user;
  }

  // ── Two-Factor Authentication ────────────────────────────────────────

  /** Begin 2FA enrollment — generates secret, otpauth URL, and backup codes. */
  async setup2FA(): Promise<TwoFactorSetupResult> {
    return this.http.request<TwoFactorSetupResult>('/v1/auth/2fa/setup', {
      method: 'POST',
    });
  }

  /** Confirm 2FA enrollment with a 6-digit code. */
  async enable2FA(code: string): Promise<{ enabled: boolean }> {
    return this.http.request<{ enabled: boolean }>('/v1/auth/2fa/enable', {
      method: 'POST',
      body: { code },
    });
  }

  /** Complete 2FA login with a temp token and code (TOTP or backup). */
  async verify2FA(tempToken: string, code: string): Promise<AuthSession> {
    const session = await this.http.request<AuthSession>('/v1/auth/2fa/verify', {
      method: 'POST',
      body: { tempToken, code },
    });
    this.http.setToken(session.token);
    return session;
  }

  /** Disable 2FA (requires password + current code). */
  async disable2FA(password: string, code: string): Promise<{ disabled: boolean }> {
    return this.http.request<{ disabled: boolean }>('/v1/auth/2fa/disable', {
      method: 'POST',
      body: { password, code },
    });
  }

  /** Regenerate backup codes (requires auth). */
  async regenerateBackupCodes(): Promise<{ backupCodes: string[] }> {
    return this.http.request<{ backupCodes: string[] }>(
      '/v1/auth/2fa/backup-codes',
      { method: 'POST' },
    );
  }

  /** Request a magic sign-in link. */
  async requestMagicLink(email: string): Promise<MagicLinkResult> {
    return this.http.request<MagicLinkResult>('/v1/auth/magic-link', {
      method: 'POST',
      body: { email },
    });
  }

  /** Verify a magic link token and log in. */
  async verifyMagicLink(token: string): Promise<AuthSession> {
    const session = await this.http.request<AuthSession>('/v1/auth/magic-link/verify', {
      method: 'POST',
      body: { token },
    });
    this.http.setToken(session.token);
    return session;
  }

  /** Request a password reset link. */
  async requestPasswordReset(email: string): Promise<MagicLinkResult> {
    return this.http.request<MagicLinkResult>('/v1/auth/password-reset', {
      method: 'POST',
      body: { email },
    });
  }

  /** Confirm a password reset and log in. */
  async confirmPasswordReset(token: string, password: string): Promise<AuthSession> {
    const session = await this.http.request<AuthSession>('/v1/auth/password-reset/confirm', {
      method: 'POST',
      body: { token, password },
    });
    this.http.setToken(session.token);
    return session;
  }

  // ── Push Notifications ─────────────────────────────────────────────────

  /** Get the VAPID public key for browser pushManager.subscribe(). */
  async getVapidKey(): Promise<string> {
    const { publicKey } = await this.http.request<{ publicKey: string }>(
      '/v1/notifications/vapid-key',
    );
    return publicKey;
  }

  /** Register a device for push notifications. */
  async registerDevice(input: {
    token: string;
    platform?: 'web' | 'ios' | 'android';
    pushService?: 'fcm' | 'apns' | 'web_push';
    metadata?: Record<string, unknown>;
  }): Promise<{ device: { id: string; platform: string; active: boolean } }> {
    return this.http.request('/v1/notifications/devices', { method: 'POST', body: input });
  }

  /** List registered devices. */
  async listDevices(): Promise<NotificationDevice[]> {
    const { devices } = await this.http.request<{ devices: NotificationDevice[] }>(
      '/v1/notifications/devices',
    );
    return devices;
  }

  /** Deactivate a device. */
  async deactivateDevice(deviceId: string): Promise<void> {
    await this.http.request(`/v1/notifications/devices/${deviceId}`, { method: 'DELETE' });
  }

  /** Send a push notification to yourself. */
  async sendNotification(input: {
    title: string;
    body: string;
    data?: Record<string, unknown>;
    target?: 'all' | 'web' | 'ios' | 'android';
  }): Promise<{ notification: { id: string; status: string; deliveredAt: string | null } }> {
    return this.http.request('/v1/notifications', { method: 'POST', body: input });
  }

  /** List your notifications. */
  async listNotifications(limit = 50): Promise<Notification[]> {
    const { notifications } = await this.http.request<{ notifications: Notification[] }>(
      `/v1/notifications?limit=${limit}`,
    );
    return notifications;
  }

  /** Get notification stats. */
  async notificationStats(): Promise<{ total: number; sent: number; pending: number; failed: number }> {
    return this.http.request('/v1/notifications/stats');
  }

  /** Sign out — clears the token from the HTTP client. */
  signOut(): void {
    this.http.setToken(null);
  }

  // ── Admin operations ──────────────────────────────────────────────────

  /** List all users (admin only). */
  async listUsers(): Promise<AuthUser[]> {
    const { users } = await this.http.request<{ users: AuthUser[] }>('/v1/auth/users');
    return users;
  }

  /** Update a user's metadata or role (admin only). */
  async updateUser(
    userId: string,
    patch: { metadata?: Record<string, unknown>; role?: string },
  ): Promise<AuthUser> {
    const { user } = await this.http.request<{ user: AuthUser }>(
      `/v1/auth/users/${userId}`,
      { method: 'PATCH', body: patch },
    );
    return user;
  }

  /** Delete a user (admin only). */
  async deleteUser(userId: string): Promise<void> {
    await this.http.request(`/v1/auth/users/${userId}`, { method: 'DELETE' });
  }

  // ── Self-service ────────────────────────────────────────────────────

  /** Update your own profile metadata. */
  async updateProfile(
    metadata: Record<string, unknown>,
  ): Promise<AuthUser> {
    const { user } = await this.http.request<{ user: AuthUser }>(
      '/v1/auth/profile',
      { method: 'PATCH', body: { metadata } },
    );
    return user;
  }

  /** Change your password (verifies current password first). */
  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<AuthSession> {
    const session = await this.http.request<AuthSession>('/v1/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    this.http.setToken(session.token);
    return session;
  }

  /** Delete your own account. Irreversible. */
  async deleteAccount(): Promise<void> {
    await this.http.request('/v1/auth/account', { method: 'DELETE' });
    this.http.setToken(null);
  }
}
