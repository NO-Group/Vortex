import type { Knex } from 'knex';
import { ApiError } from '../errors.js';
import { hashPassword } from './passwords.js';
import { signToken, type TokenConfig } from './tokens.js';
import { BYOK_PROVIDERS, type ByokProvider, type ByokAccount, type ByokOAuthResult } from './byok-oauth.types.js';
import { EncryptionService } from '../security/encryption.service.js';

interface ProviderRow {
  id: string;
  owner_id: string;
  name: string;
  display_name: string;
  client_id: string;
  client_secret_encrypted: string;
  auth_url: string;
  token_url: string;
  userinfo_url: string;
  scopes: string;
  extra: Record<string, unknown> | null;
  enabled: boolean;
  discovery_url: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AccountRow {
  id: string;
  user_id: string;
  owner_id: string;
  provider: string;
  provider_user_id: string;
  provider_email: string | null;
  profile: Record<string, unknown> | null;
  linked_at: Date | string;
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

function toProvider(row: ProviderRow, enc: EncryptionService): ByokProvider {
  let secret = '';
  try {
    secret = enc.decryptFromDb(row.client_secret_encrypted);
  } catch {
    secret = '';
  }
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    displayName: row.display_name,
    clientId: row.client_id,
    clientSecret: secret,
    authUrl: row.auth_url,
    tokenUrl: row.token_url,
    userinfoUrl: row.userinfo_url,
    scopes: row.scopes,
    extra: row.extra ?? null,
    enabled: row.enabled,
    discoveryUrl: row.discovery_url,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function toAccount(row: AccountRow): ByokAccount {
  return {
    id: row.id,
    userId: row.user_id,
    ownerId: row.owner_id,
    provider: row.provider,
    providerUserId: row.provider_user_id,
    providerEmail: row.provider_email,
    profile: row.profile ?? null,
    linkedAt: new Date(row.linked_at).toISOString(),
  };
}

/**
 * BYOK OAuth — each Vortex user brings their own provider client_id/secret.
 * Secrets encrypted at rest via AES-256-GCM.
 */
export class ByokOAuthService {
  private enc = new EncryptionService();

  constructor(
    private readonly db: Knex,
    private readonly tokenConfig: TokenConfig,
    private readonly opts: { publicAppUrl: string },
  ) {}

  // ── Provider management (per-user BYOK) ───────────────────────────────

  async listMyProviders(ownerId: string): Promise<ByokProvider[]> {
    const rows = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ owner_id: ownerId }).orderBy('name');
    return rows.map((r) => toProvider(r, this.enc));
  }

  async listPublicProviders(): Promise<Array<{ name: string; displayName: string; scopes: string; ownerId: string }>> {
    const rows = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ enabled: true }).orderBy('name');
    return rows.map((r) => ({ name: r.name, displayName: r.display_name, scopes: r.scopes, ownerId: r.owner_id }));
  }

  async listEnabledProviders(): Promise<ByokProvider[]> {
    const rows = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ enabled: true }).orderBy('name');
    return rows.map((r) => toProvider(r, this.enc));
  }

  async getProvider(name: string): Promise<ByokProvider | null> {
    // For BYOK, provider name may be duplicated across owners — return first enabled
    const row = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ name, enabled: true }).first();
    return row ? toProvider(row, this.enc) : null;
  }

  async getMyProvider(ownerId: string, name: string): Promise<ByokProvider | null> {
    const row = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ owner_id: ownerId, name }).first();
    return row ? toProvider(row, this.enc) : null;
  }

  async upsertMyProvider(
    ownerId: string,
    input: {
      name: string;
      clientId: string;
      clientSecret: string;
      scopes?: string;
      extra?: Record<string, unknown>;
      enabled?: boolean;
      displayName?: string;
      discoveryUrl?: string;
      authUrl?: string;
      tokenUrl?: string;
      userinfoUrl?: string;
    },
  ): Promise<ByokProvider> {
    const def = BYOK_PROVIDERS[input.name];
    if (!def && input.name !== 'custom' && !input.authUrl) {
      throw ApiError.badRequest(`Unknown provider "${input.name}" — supply authUrl/tokenUrl for custom`);
    }
    if (input.clientId.length > 512) throw ApiError.badRequest('clientId too long');
    if (input.clientSecret.length > 2048) throw ApiError.badRequest('clientSecret too long');

    let discovered: { authUrl: string; tokenUrl: string; userinfoUrl: string } | null = null;
    if (input.discoveryUrl) discovered = await this.discoverOidc(input.discoveryUrl);

    const encrypted = this.enc.encryptForDb(input.clientSecret);

    const existing = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ owner_id: ownerId, name: input.name }).first();

    const authUrl = discovered?.authUrl ?? input.authUrl ?? def?.authUrl ?? '';
    const tokenUrl = discovered?.tokenUrl ?? input.tokenUrl ?? def?.tokenUrl ?? '';
    const userinfoUrl = discovered?.userinfoUrl ?? input.userinfoUrl ?? def?.userinfoUrl ?? '';

    if (!authUrl || !tokenUrl) throw ApiError.badRequest('authUrl and tokenUrl are required for this provider');

    if (existing) {
      const [row] = await this.db<ProviderRow>('vortex_byok_oauth_providers').where({ id: existing.id }).update({
        client_id: input.clientId,
        client_secret_encrypted: encrypted,
        scopes: input.scopes ?? existing.scopes,
        extra: input.extra ?? existing.extra,
        enabled: input.enabled ?? existing.enabled,
        display_name: input.displayName ?? existing.display_name,
        discovery_url: input.discoveryUrl ?? existing.discovery_url,
        auth_url: authUrl,
        token_url: tokenUrl,
        userinfo_url: userinfoUrl,
        updated_at: this.db.fn.now(),
      }).returning('*');
      return toProvider(row!, this.enc);
    }

    const [row] = await this.db<ProviderRow>('vortex_byok_oauth_providers').insert({
      owner_id: ownerId,
      name: input.name,
      display_name: input.displayName ?? def?.displayName ?? input.name,
      client_id: input.clientId,
      client_secret_encrypted: encrypted,
      auth_url: authUrl,
      token_url: tokenUrl,
      userinfo_url: userinfoUrl,
      scopes: input.scopes ?? def?.scopes ?? 'openid profile email',
      extra: input.extra ?? null,
      enabled: input.enabled ?? true,
      discovery_url: input.discoveryUrl ?? null,
    }).returning('*');
    return toProvider(row!, this.enc);
  }

  async removeMyProvider(ownerId: string, name: string): Promise<void> {
    const provider = await this.getMyProvider(ownerId, name);
    if (!provider) throw ApiError.notFound(`Provider "${name}" not found`);
    await this.db('vortex_byok_oauth_accounts').where({ owner_id: ownerId, provider: name }).del();
    await this.db('vortex_byok_oauth_providers').where({ id: provider.id }).del();
  }

  async discoverOidc(discoveryUrl: string): Promise<{ authUrl: string; tokenUrl: string; userinfoUrl: string }> {
    let parsed: URL;
    try { parsed = new URL(discoveryUrl); } catch { throw ApiError.badRequest('Invalid discovery URL'); }
    if (parsed.protocol !== 'https:') throw ApiError.badRequest('Discovery URL must use HTTPS');
    const hostname = parsed.hostname;
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname === '127.0.0.1' || hostname === '::1') {
      throw ApiError.badRequest('Discovery URL must point to a public host');
    }
    // Block private ranges
    if (/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname)) throw ApiError.badRequest('Discovery URL blocked (private network)');
    let res: Response;
    try { res = await fetch(discoveryUrl, { headers: { accept: 'application/json' }, redirect: 'follow', signal: AbortSignal.timeout(5000) }); }
    catch (err) { throw ApiError.badRequest(`Discovery fetch failed: ${(err as Error).message}`); }
    if (!res.ok) throw ApiError.badRequest(`Discovery returned HTTP ${res.status}`);
    const doc = (await res.json()) as Record<string, unknown>;
    const authUrl = doc.authorization_endpoint as string | undefined;
    const tokenUrl = doc.token_endpoint as string | undefined;
    const userinfoUrl = (doc.userinfo_endpoint as string | undefined) ?? '';
    if (!authUrl || !tokenUrl) throw ApiError.badRequest('Discovery missing authorization_endpoint or token_endpoint');
    return { authUrl, tokenUrl, userinfoUrl };
  }

  // ── OAuth flow ────────────────────────────────────────────────────────

  async getAuthorizeUrl(providerName: string, redirectUri: string, state: string): Promise<string> {
    const provider = await this.getProvider(providerName);
    if (!provider) throw ApiError.notFound(`Provider "${providerName}" not configured (BYOK owner must configure it first)`);
    if (!provider.enabled) throw ApiError.badRequest(`Provider "${providerName}" disabled`);
    if (!provider.authUrl) throw ApiError.badRequest(`Provider "${providerName}" has no authorization URL`);
    const params = new URLSearchParams({ client_id: provider.clientId, redirect_uri: redirectUri, response_type: 'code', scope: provider.scopes, state });
    return `${provider.authUrl}?${params}`;
  }

  async handleCallback(providerName: string, code: string, redirectUri: string): Promise<ByokOAuthResult> {
    const provider = await this.getProvider(providerName);
    if (!provider) throw ApiError.notFound(`Provider "${providerName}" not configured`);

    const tokenRes = await fetch(provider.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ client_id: provider.clientId, client_secret: provider.clientSecret, code, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
      signal: AbortSignal.timeout(10000),
    });
    if (!tokenRes.ok) throw ApiError.unauthorized(`Token exchange failed: ${tokenRes.status}`);
    const tokenBody = (await tokenRes.json()) as Record<string, unknown>;
    const accessToken = tokenBody.access_token as string | undefined;
    if (!accessToken) throw ApiError.unauthorized('No access_token from provider');

    const profileRes = await fetch(provider.userinfoUrl || provider.tokenUrl, {
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!profileRes.ok) throw ApiError.unauthorized(`Profile fetch failed: ${profileRes.status}`);
    const profile = (await profileRes.json()) as Record<string, unknown>;
    const providerUserId = String(profile.sub ?? profile.id ?? (profile as any).userId ?? profile.email ?? '');
    const providerEmail = (profile.email as string | undefined)?.toLowerCase() ?? null;
    if (!providerUserId) throw ApiError.unauthorized('Provider returned no user ID');

    // Find existing user by linked account
    const [linked] = await this.db<AccountRow>('vortex_byok_oauth_accounts').where({ provider: providerName, provider_user_id: providerUserId, owner_id: provider.ownerId }).limit(1);
    let userRow: UserRow | undefined = linked ? await this.db<UserRow>('users').where({ id: linked.user_id }).first() : undefined;
    if (!userRow && providerEmail) userRow = await this.db<UserRow>('users').where({ email: providerEmail }).first();
    const isNewUser = !userRow;
    if (!userRow) {
      const [newRow] = await this.db<UserRow>('users').insert({
        email: providerEmail ?? `byok-${providerName}-${providerUserId}@vortex.local`,
        password_hash: await hashPassword(`byok:${providerName}:${providerUserId}:${Date.now()}`),
        role: 'user',
        metadata: { provider: providerName, ...(profile.picture ? { picture: profile.picture } : {}), ...(profile.name ? { name: profile.name } : {}) },
      }).returning('*');
      userRow = newRow;
    }
    if (!userRow) throw new ApiError(500, 'internal', 'User creation failed');

    await this.db('vortex_byok_oauth_accounts').insert({
      user_id: userRow.id,
      owner_id: provider.ownerId,
      provider: providerName,
      provider_user_id: providerUserId,
      provider_email: providerEmail,
      profile,
    }).onConflict(['provider', 'provider_user_id', 'owner_id']).ignore();

    const token = signToken({ userId: userRow.id, email: userRow.email, role: userRow.role as 'user'|'admin', meta: userRow.metadata ?? {} }, this.tokenConfig);
    return { session: { user: { id: userRow.id, email: userRow.email, role: userRow.role, metadata: userRow.metadata ?? {}, createdAt: new Date(userRow.created_at).toISOString() }, token, expiresIn: 3600 }, isNewUser, linkedProvider: providerName };
  }

  async listAccounts(userId: string): Promise<ByokAccount[]> {
    const rows = await this.db<AccountRow>('vortex_byok_oauth_accounts').where({ user_id: userId }).orderBy('linked_at');
    return rows.map(toAccount);
  }

  async unlinkAccount(userId: string, providerName: string): Promise<void> {
    const deleted = await this.db('vortex_byok_oauth_accounts').where({ user_id: userId, provider: providerName }).del();
    if (!deleted) throw ApiError.notFound('Account not linked');
  }

  redirectUri(providerName: string): string {
    const base = this.opts.publicAppUrl.replace(/\/+$/, '');
    return `${base}/v1/auth/byok/oauth/${providerName}/callback`;
  }
}
