# Vortex API Reference

Every endpoint under `/v1` is documented here. All endpoints require a
JWT bearer token in the `Authorization` header unless marked as public.

## Base URL

```
https://<your-vortex-url>/v1
```

## Authentication

All requests (except public ones) must include:

```
Authorization: Bearer <jwt>
```

Admin-only endpoints additionally require the `admin` role.

---

## Auth

### POST /v1/auth/signup

Register a new account. Returns a session with a JWT.

**Body:**
```json
{ "email": "user@example.com", "password": "secret123", "metadata": {} }
```

**Response (201):**
```json
{ "user": { "id": "...", "email": "...", "role": "user", "metadata": {}, "createdAt": "..." }, "token": "...", "expiresIn": 3600 }
```

### POST /v1/auth/login

Log in with email + password.

**Body:**
```json
{ "email": "user@example.com", "password": "secret123" }
```

**Response (200):** Same as signup.

### GET /v1/auth/me

Get the authenticated user's profile.

**Response (200):**
```json
{ "id": "...", "email": "...", "role": "user", "metadata": {}, "createdAt": "..." }
```

### POST /v1/auth/magic-link

Request a magic link for passwordless login.

**Body:**
```json
{ "email": "user@example.com" }
```

### POST /v1/auth/magic-link/verify

Verify a magic link token and receive a session.

**Body:**
```json
{ "token": "..." }
```

### POST /v1/auth/password-reset

Request a password reset link.

**Body:**
```json
{ "email": "user@example.com" }
```

### POST /v1/auth/password-reset/confirm

Set a new password using a reset token.

**Body:**
```json
{ "token": "...", "password": "newsecret123" }
```

### PATCH /v1/auth/profile

Update your own profile metadata.

**Body:**
```json
{ "metadata": { "displayName": "Alice", "avatar": "/me.png" } }
```

### POST /v1/auth/password

Change your password (verifies current password first).

**Body:**
```json
{ "currentPassword": "oldpass", "newPassword": "newpass123" }
```

### DELETE /v1/auth/account

Delete your own account. Irreversible.

### GET /v1/auth/users *(admin)*

List all accounts.

### PATCH /v1/auth/users/:id *(admin)*

Change a user's role or metadata.

**Body:**
```json
{ "role": "admin", "metadata": {} }
```

### DELETE /v1/auth/users/:id *(admin)*

Delete a user account.

---

## OAuth

### GET /v1/auth/oauth/providers

List available OAuth providers.

### GET /v1/auth/oauth/:provider/authorize

Get the OAuth authorize URL for a provider.

### POST /v1/auth/oauth/:provider/callback

Handle the OAuth callback. Returns a session.

### GET /v1/auth/oauth/accounts

List linked OAuth accounts.

### DELETE /v1/auth/oauth/accounts/:provider

Unlink an OAuth account.

---

## Database

### POST /v1/db/:table/query

Execute a query against a table.

**Body:**
```json
{
  "columns": ["id", "title"],
  "filters": [{ "column": "owner_id", "op": "eq", "value": "..." }],
  "order": [{ "column": "created_at", "direction": "desc" }],
  "limit": 20,
  "offset": 0
}
```

### POST /v1/db/:table

Insert rows into a table.

**Body:**
```json
{ "rows": [{ "title": "Hello", "owner_id": "..." }] }
```

### POST /v1/db/:table/upsert

Insert or update rows on conflict.

**Body:**
```json
{ "rows": [{ "id": "...", "title": "Updated" }], "conflictKeys": ["id"], "patch": { "title": "Updated" } }
```

### PATCH /v1/db/:table

Update rows matching filters.

**Body:**
```json
{ "patch": { "status": "done" }, "filters": [{ "column": "id", "op": "eq", "value": "..." }] }
```

### DELETE /v1/db/:table

Delete rows matching filters.

**Body:**
```json
{ "filters": [{ "column": "id", "op": "eq", "value": "..." }] }
```

### GET /v1/db/tables

List non-system table names.

### POST /v1/db/:table/create

Create a new table with custom columns.

**Body:**
```json
{ "columns": [{ "name": "title", "type": "text", "required": true }] }
```

### GET /v1/db/:table/schema

Get the column definitions for a table.

---

## Storage

### POST /v1/storage/buckets

Create a bucket.

**Body:**
```json
{ "name": "images", "public": false }
```

### GET /v1/storage/buckets

List all buckets.

### DELETE /v1/storage/buckets/:name

Delete a bucket.

### POST /v1/storage/upload?key=<path>

Upload an object. Body is the raw file bytes.

### GET /v1/storage/object?key=<path>

Download an object.

### DELETE /v1/storage/object

Delete an object.

**Body:**
```json
{ "key": "images/photo.jpg" }
```

### GET /v1/storage/list?bucket=<name>&prefix=<prefix>

List objects in a bucket.

### GET /v1/storage/stats

Get storage usage statistics.

**Response:**
```json
{ "totalObjects": 42, "totalSize": 1048576, "byBucket": { "images": { "count": 10, "size": 524288 } } }
```

### POST /v1/storage/presign-upload

Get a presigned upload URL for direct-to-storage uploads.

### POST /v1/storage/presign-download

Get a presigned download URL.

### GET /v1/storage/:bucket/:path

Access a public object (no auth required for public buckets).

**Query params:** `w`, `h`, `fit`, `fmt`, `quality`, `crop`, `grayscale`, `sepia`, `rotate`, `flipH`, `flipV`

---

## Realtime

### WS /v1/realtime?token=<jwt>

WebSocket connection for realtime subscriptions.

**Client → Server messages:**
```json
{ "type": "vortex:subscribe", "channel": "table:notes", "since": 0 }
{ "type": "vortex:unsubscribe", "channel": "table:notes" }
{ "type": "vortex:broadcast", "channel": "room:general", "event": "message", "payload": { "body": "Hello" } }
{ "type": "vortex:presence", "action": "track", "channel": "room:general", "state": { "name": "Alice" } }
{ "type": "vortex:presence", "action": "untrack", "channel": "room:general" }
```

**Server → Client messages:**
```json
{ "type": "vortex:welcome", "clientId": "..." }
{ "type": "vortex:event", "seq": 1, "table": "notes", "action": "INSERT", "rows": [...] }
{ "type": "vortex:replay", "channel": "table:notes", "count": 3, "cursor": 5, "truncated": false }
{ "type": "vortex:broadcast", "channel": "room:general", "event": "message", "payload": { "body": "Hello" } }
{ "type": "vortex:presence_sync", "channel": "room:general", "peers": [...] }
{ "type": "vortex:presence_diff", "channel": "room:general", "joins": [...], "leaves": [...] }
```

---

## Functions

### POST /v1/functions

Deploy a function.

**Body:**
```json
{ "name": "hello", "source": "export default async function(ctx) { return { status: 200, body: 'Hello' }; }", "title": "Hello Function" }
```

### GET /v1/functions

List your functions.

### GET /v1/functions/:name

Get a function's details.

### PATCH /v1/functions/:name

Update a function (source, title, or status).

### DELETE /v1/functions/:name

Delete a function.

### ALL /v1/functions/:name

Invoke a function via any HTTP method. The function's default export receives a context object and returns a response.

---

## Apps

### POST /v1/apps

Create an app.

**Body:**
```json
{ "name": "my-app", "title": "My App" }
```

### GET /v1/apps

List your apps.

### GET /v1/apps/:name

Get an app's details.

### DELETE /v1/apps/:name

Delete an app.

### POST /v1/apps/:name/files

Deploy files to an app.

### GET /v1/apps/:name/files

List app files.

### DELETE /v1/apps/:name/files

Delete app files.

---

## Policies

### POST /v1/policies

Create a row policy.

**Body:**
```json
{ "name": "users_read_own", "tableName": "notes", "action": "select", "using": { "column": "owner_id", "op": "eq", "value": "{identity.sub}" }, "roles": ["user"], "enabled": true }
```

### GET /v1/policies

List all policies.

### GET /v1/policies/:name

Get a policy's details.

### PATCH /v1/policies/:name

Update a policy.

### DELETE /v1/policies/:name

Delete a policy.

### POST /v1/policies/preview

Preview a policy's SQL without saving.

---

## SQL

### POST /v1/sql *(admin)*

Execute raw SQL. The query is EXPLAINed before execution for cost governance.

**Body:**
```json
{ "sql": "SELECT * FROM notes WHERE owner_id = $1", "params": ["..."] }
```

---

## Insights

### GET /v1/insights

Get governance insights (query log, cost statistics, slow queries).

---

## Notifications

### POST /v1/notifications/devices

Register a push notification device.

**Body:**
```json
{ "token": "...", "platform": "web", "pushService": "web_push" }
```

### GET /v1/notifications/devices

List registered devices.

### GET /v1/notifications

List notifications.

### POST /v1/notifications

Send a notification.

**Body:**
```json
{ "title": "Hello", "body": "World", "target": "all", "data": {} }
```

### GET /v1/notifications/stats

Get notification statistics.

---

## Webhooks

### POST /v1/webhooks

Register a webhook endpoint.

**Body:**
```json
{ "url": "https://example.com/webhooks", "events": ["database.insert"] }
```

### GET /v1/webhooks

List your webhooks.

### PATCH /v1/webhooks/:id

Update a webhook (url, events, active).

### DELETE /v1/webhooks/:id

Delete a webhook.

### POST /v1/webhooks/:id/secret

Regenerate the signing secret.

### GET /v1/webhooks/:id/log?limit=50

View delivery history.

---

## Health

### GET /v1/health

Check engine health (public, no auth required).

**Response:**
```json
{ "status": "ok", "engine": "vortex", "version": "0.9.0", "realtime": { "connections": 3 } }
```

---

## Chat (E2E Relay)

All chat endpoints require auth (`Authorization: Bearer <JWT>` or `vortex_live_/pk_/sk_` via `requireAuthWithApiKeys`). Server is zero-knowledge — never inspects plaintext.

### POST /v1/chat/keys

Publish identity public key + batch of one-time prekeys (public material only).

**Body:**
```json
{ "identityKey": { "publicKey": "base64...", "fingerprint": "abc123..." }, "prekeys": ["base64...", "..."] }
```
`prekeys` 1..200, each 20..5000 chars. Rate 30/min.

**Response 201:** `{ "ok": true }`

### GET /v1/chat/keys/:userId

Fetch prekey bundle for a user. Atomically marks one `e2e_prekeys` row `used=true`.

**Response 200:**
```json
{ "identityKey": { "user_id": "...", "public_key": "...", "fingerprint": "..." }, "prekey": { "id": "...", "public_key": "...", "used": true } }
```
`prekey` may be `null` if exhausted — caller must handle (Signal-style).

### POST /v1/chat/messages

Relay opaque ciphertext. Server validates shape only.

**Body:**
```json
{ "recipientId": "uuid", "ciphertext": "opaque...", "nonce": "...", "ephemeralPubkey": "..." }
```
`ciphertext` 16..80_000 chars. Rate 60/min.

**Response 201:**
```json
{ "id": "...", "senderId": "...", "recipientId": "...", "createdAt": "..." }
```

### GET /v1/chat/messages

List pending ciphertexts addressed to caller.

**Response 200:** `{ "messages": [{ "id": "...", "sender_id": "...", "recipient_id": "...", "ciphertext": "...", "created_at": "...", "expires_at": "..." }] }`

### DELETE /v1/chat/messages/:id

Delete (ack) a message — recipient only. Also `POST /chat/messages/:id/read` marks read.

**SDK:** `vortex.chat.publishKeys()`, `getPrekeyBundle(userId)`, `sendMessage({recipientId,ciphertext})`, `listMessages()`, `ackMessage(id)`.

---

## JASON — Secure Container

### POST /v1/platform/jason/seal

Seal JSON into `.jason` bytes. Rate 10/min.

**Body:**
```json
{ "data": { "hello": "world" }, "password": "optional", "key": "base64-32B-optional" }
```
Provide `key` (raw 32B base64) OR `password` (Argon2id). No key → password required.

**Response 200:** `{ "jason": "base64...", "header": { "magic": "JASON", "version": 1, "flags": 0, "kdf": "argon2id" } }`

### POST /v1/platform/jason/open

Open `.jason` bytes to JSON.

**Body:**
```json
{ "jason": "base64...", "password": "...", "key": "base64..." }
```

**Response 200:** `{ "data": { "hello": "world" } }`

### POST /v1/platform/jason/convert

Bulk convert DB rows or file to/from JASON (streaming flag for >64MB).

**Headers:** `X-Request-Id: <uuid>` — echoed on every response; generate one if missing. Invalid UUIDs get a fresh `randomUUID()`.

**Rate limits (per IP):** `auth` 100/15m on `/v1/auth`, `api` 300/m on `/v1/*`, `platform` 100/m on `/v1/platform/*`, `jason` 10/m on `/v1/platform/jason*`, `chat:keys` 30/m, `chat:messages` 60/m, `upload` 200/h, `public storage` 60/m.

---

---

## Audit

### GET /v1/audit/log

List audit log entries for the authenticated user (or any user if admin).

**Query params:** `action`, `userId` *(admin only)*, `limit` (default 50, max 200), `offset`

**Response (200):**
```json
{
  "entries": [{
    "id": "...", "user_id": "...", "role": "user",
    "action": "database.insert", "resource_type": "table",
    "resource_id": "notes", "metadata": { "count": 3 },
    "created_at": "..."
  }],
  "count": 1
}
```

### GET /v1/audit/stats

Get audit statistics for the authenticated user (or a target user if admin).

**Query params:** `userId` *(admin only)*

**Response (200):**
```json
{
  "totalActions": 42,
  "byAction": { "database.insert": 10, "storage.upload": 5 },
  "byResource": { "table": 15, "object": 5 },
  "lastActive": "..."
}
```

---

## API Keys

### POST /v1/api-keys

Create a new service API key. The full key is returned only at creation.

**Body:**
```json
{ "name": "production-server", "key_type": "live|publishable|secret", "scopes": ["database:read", "storage:write"], "app_id": "optional" }
```

**Response (201):**
```json
{
  "apiKey": {
    "id": "...", "name": "production-server",
    "key": "vortex_live_abc123...", "key_prefix": "vortex_live_abc1",
    "scopes": ["database:read", "storage:write"], "created_at": "..."
  }
}
```

### GET /v1/api-keys

List active API keys for the authenticated user.

**Response (200):**
```json
{
  "apiKeys": [{
    "id": "...", "name": "...", "key_prefix": "vortex_live_...",
    "scopes": ["database:read"], "last_used_at": "...",
    "created_at": "...", "revoked_at": null
  }]
}
```

### DELETE /v1/api-keys/:id

Revoke (permanently delete) an API key. Irreversible.

**Response:** 204 No Content

### POST /v1/api-keys/:id/rotate

Rotate a key — creates new key with same `name/scopes/key_type/app_id`, revokes old atomically. Returns new `key` (show once).

### Using API keys (3 types)

| Prefix | Type | Role | Grants |
|--------|------|------|--------|
| `vortex_pk_` | **publishable** | `anon` | Public reads only (public buckets/tables) — Supabase `anon` equivalent |
| `vortex_sk_` | **secret** | `service` | Full service access — bypasses RLS where service role allowed |
| `vortex_live_` | **live** | `apikey` | Legacy full access — same as before |

All data-plane families accept them via `requireAuthWithApiKeys(ctx.db, jwt)`: `db/*`, `functions`, `chat`, `vector`, `search/fulltext`, `storage/*` (6 files), `platform/*`, `jason`. Send as bearer:

```
Authorization: Bearer vortex_pk_abc123...
# or vortex_sk_... or vortex_live_...
```

Or via `X-Vortex-Api-Key` header. Keys are hashed `sha256` at rest, prefix stored as `key_prefix` for display. `scopes` (optional) controls per-key access; unscoped = full for that key type's role.

---

## Two-Factor Authentication (2FA)

### POST /v1/auth/2fa/setup

Begin 2FA enrollment. Requires authentication.

**Response (200):**
```json
{
  "secret": "JBSWY3DPEHPK3PXP...",
  "otpauthUrl": "otpauth://totp/Vortex:user@example.com?secret=...",
  "backupCodes": ["CODE1", "CODE2", "CODE3", "CODE4", "CODE5", "CODE6", "CODE7", "CODE8"]
}
```

### POST /v1/auth/2fa/enable

Confirm 2FA enrollment with a 6-digit code.

**Body:**
```json
{ "code": "123456" }
```

**Response (200):**
```json
{ "enabled": true }
```

### POST /v1/auth/2fa/verify

Complete 2FA login. Uses a temporary token from the login challenge.

**Body:**
```json
{ "tempToken": "abc123...", "code": "123456" }
```

**Response (200):**
```json
{ "user": { "...": "..." }, "token": "...", "expiresIn": 3600 }
```

### POST /v1/auth/2fa/disable

Disable 2FA. Requires authentication + current password.

**Body:**
```json
{ "password": "currentpass", "code": "123456" }
```

**Response (200):**
```json
{ "disabled": true }
```

### POST /v1/auth/2fa/backup-codes

Regenerate backup codes. Requires authentication.

**Response (200):**
```json
{ "backupCodes": ["NEW1", "NEW2", "NEW3", "NEW4", "NEW5", "NEW6", "NEW7", "NEW8"] }
```

### 2FA Login Flow

When a user with 2FA enabled logs in, the `/v1/auth/login` endpoint returns a challenge instead of a session:

```json
{ "twoFactorRequired": true, "tempToken": "abc123..." }
```

The client then calls `/v1/auth/2fa/verify` with the `tempToken` and the 6-digit code from the user's authenticator app (or a backup code).

Supported authenticator apps: Google Authenticator, Authy, 1Password, Bitwarden, any TOTP-compatible app.

---

## Feature Flags

### POST /v1/flags

Create a new feature flag.

**Body:**
```json
{
  "key": "new-dashboard",
  "description": "New dashboard UI",
  "status": "gradual",
  "rolloutPercentage": 25,
  "targeting": { "roles": ["admin"] },
  "variants": [{ "name": "A", "value": "control" }, { "name": "B", "value": "treatment" }]
}
```

**Response (201):**
```json
{ "flag": { "id": "...", "key": "new-dashboard", "status": "gradual", "...": "..." } }
```

### GET /v1/flags

List all feature flags for the authenticated user.

### PATCH /v1/flags/:id

Update a feature flag (status, rollout percentage, targeting, variants).

### DELETE /v1/flags/:id

Delete a feature flag.

### GET /v1/flags/evaluate?key=

Evaluate a single flag for the authenticated user.

**Response (200):**
```json
{
  "key": "new-dashboard",
  "enabled": true,
  "variant": "A",
  "reason": "gradual_in"
}
```

The `reason` field is one of: `on`, `off`, `gradual_in`, `gradual_out`, `targeted_out`, `not_found`.

### GET /v1/flags/evaluate-all

Evaluate all flags for the authenticated user at once.

**Response (200):**
```json
{ "flags": { "new-dashboard": true, "dark-mode": false } }
```

### Flag Statuses

| Status | Behavior |
|---|---|
| `off` | Flag is disabled for all users |
| `on` | Flag is enabled for all users |
| `gradual` | Flag is enabled for a percentage of users (0-100) |

### Targeting

Flags can target specific users and roles:

```json
{
  "targeting": {
    "roles": ["admin", "beta-tester"],
    "userIds": ["user-uuid-1", "user-uuid-2"]
  }
}
```

If either `roles` or `userIds` is specified and the user doesn't match, the flag is disabled with reason `targeted_out`.

### Gradual Rollouts

Gradual rollouts use deterministic hash bucketing — the same user always gets the same result for the same flag. The `rolloutPercentage` field controls how many users see the flag (0-100).

---

## Vector Search

### POST /v1/vector/collections

Create a vector collection.

**Body:**
```json
{ "name": "documents", "description": "Embedded documents", "dimensions": 1536 }
```

**Response (201):**
```json
{ "collection": { "id": "...", "name": "documents", "dimensions": 1536, "...": "..." } }
```

### GET /v1/vector/collections

List all vector collections.

### DELETE /v1/vector/collections/:id

Delete a collection and all its items.

### POST /v1/vector/collections/:id/items

Insert a vector.

**Body:**
```json
{
  "itemId": "doc-1",
  "vector": [0.1, 0.2, 0.3, "..."],
  "payload": { "title": "Hello", "category": "docs" }
}
```

**Response (201):**
```json
{ "item": { "id": "...", "item_id": "doc-1", "...": "..." } }
```

### PATCH /v1/vector/collections/:id/items

Upsert a vector (insert or update by `item_id`).

### DELETE /v1/vector/collections/:id/items/:itemId

Delete a vector.

### GET /v1/vector/collections/:id/items

List vectors in a collection. Query param: `limit` (default 100).

### POST /v1/vector/collections/:id/search

Search for similar vectors using cosine similarity.

**Body:**
```json
{
  "vector": [0.1, 0.2, 0.3, "..."],
  "limit": 5,
  "filter": { "category": "docs" }
}
```

**Response (200):**
```json
{
  "results": [
    { "item_id": "doc-1", "score": 0.95, "payload": { "title": "Hello" } },
    { "item_id": "doc-3", "score": 0.87, "payload": null }
  ]
}
```

### Vector Search Guide

```ts
// 1. Create a collection (match your embedding model's dimension)
const collection = await vortex.vector.createCollection({
  name: 'documents',
  dimensions: 1536, // OpenAI text-embedding-3-large
});

// 2. Insert embeddings with metadata
await vortex.vector.insert(collection.id, {
  itemId: 'doc-1',
  vector: embedding1,
  payload: { title: 'Hello World', category: 'greeting' },
});

// 3. Search for similar vectors
const results = await vortex.vector.search(collection.id, queryEmbedding, {
  limit: 5,
  filter: { category: 'greeting' },
});
// [{ item_id: 'doc-1', score: 0.95, payload: {...} }]

// 4. Update a vector
await vortex.vector.upsert(collection.id, {
  itemId: 'doc-1',
  vector: newEmbedding,
  payload: { title: 'Updated', category: 'greeting' },
});
```

Cosine similarity scores range from -1 (opposite) to 1 (identical). Higher scores mean more similar vectors.

---

## Custom Domains

### POST /v1/apps/:name/domains

Add a custom domain to an app.

**Body:**
```json
{ "domain": "app.mydomain.com" }
```

**Response (201):**
```json
{
  "domain": {
    "id": "...",
    "app_name": "my-app",
    "domain": "app.mydomain.com",
    "status": "pending",
    "verification_token": "abc123...",
    "tls_status": "none",
    "dnsInstructions": {
      "domain": "app.mydomain.com",
      "type": "CNAME",
      "value": "app.vortex.local",
      "description": "Add a CNAME record..."
    }
  }
}
```

### GET /v1/apps/:name/domains

List custom domains for an app.

### DELETE /v1/apps/:name/domains/:id

Remove a custom domain from an app.

### POST /v1/apps/:name/domains/:id/verify

Verify DNS configuration and activate the domain.

**Response (200):**
```json
{ "domain": { "id": "...", "status": "active", "tls_status": "provisioning", "...": "..." } }
```

### Domain Statuses

| Status | Meaning |
|---|---|
| `pending` | Domain added, DNS not yet configured |
| `active` | DNS verified, domain is serving |
| `failed` | Verification failed |

### TLS Statuses

| Status | Meaning |
|---|---|
| `none` | No TLS configured yet |
| `provisioning` | TLS certificate is being provisioned |
| `active` | TLS certificate is active |
| `failed` | TLS provisioning failed |

### DNS Setup

When you add a custom domain, Vortex returns DNS instructions. You need to add a CNAME record at your domain registrar pointing to the Vortex routing identifier. Once DNS propagates, call the verify endpoint to activate the domain with automatic TLS (via Caddy/Let's Encrypt in production).

## Scheduled Jobs

Autonomous cron-triggered execution of Vortex Functions. The scheduler runs a 60-second tick loop, checking for enabled jobs whose `next_run_at` has passed. Each due job is compiled and executed in the VM sandbox with the same `data` and `storage` helpers available to functions.

### Create a Job

```
POST /v1/cron/jobs
```

| Field | Type | Required | Description |
|---|---|---|---|
| `name` | string | Yes | Slug name (2-40 chars, lowercase + dashes) |
| `functionName` | string | No | Linked Vortex Function to invoke |
| `cronExpression` | string | Yes | Standard 5-field cron: `min hour day month weekday` |
| `payload` | object | No | Arguments passed to the function as `req.body` |

**Example:**

```json
POST /v1/cron/jobs
{
  "name": "hourly-cleanup",
  "functionName": "cleanup-task",
  "cronExpression": "0 * * * *",
  "payload": { "limit": 100 }
}
```

Response: `201 Created` — `{ "job": { "id", "name", "functionName", "cronExpression", "payload", "status", "lastRunAt", "nextRunAt", "createdAt", "updatedAt" } }`

### List Jobs

```
GET /v1/cron/jobs
```

Response: `200 OK` — `{ "jobs": [ ... ] }`

### Get a Job

```
GET /v1/cron/jobs/:name
```

### Update a Job

```
PUT /v1/cron/jobs/:name
```

| Field | Type | Description |
|---|---|---|
| `functionName` | string \| null | Change the linked function |
| `cronExpression` | string | Change the schedule (recalculates next_run_at) |
| `payload` | object \| null | Change the payload |
| `status` | `'enabled'` \| `'disabled'` | Enable or pause the job |

### Delete a Job

```
DELETE /v1/cron/jobs/:name
```

Removes the job and all its execution history. Response: `204 No Content`.

### Manual Trigger

```
POST /v1/cron/jobs/:name/trigger
```

Executes the job immediately, bypassing the cron schedule. Optionally pass a payload override.

**Example:**

```json
POST /v1/cron/jobs/hourly-cleanup/trigger
{ "payload": { "limit": 50 } }
```

Response: `200 OK` — `{ "job": { ... }, "result": { ... } }`

### Execution History

```
GET /v1/cron/jobs/:name/runs?limit=50
```

Returns the most recent runs for a job, newest first. Each run includes status, duration, error message, and result.

Response: `200 OK` — `{ "runs": [ { "id", "jobId", "functionName", "status", "errorMessage", "result", "durationMs", "startedAt", "completedAt" } ] }`

### Run Statuses

| Status | Meaning |
|---|---|
| `success` | Function executed and returned a result |
| `error` | Function threw an error or failed to compile |
| `timeout` | Function exceeded the 30-second timeout |
| `pending` | Run recorded but not yet executed |

### Scheduler Status

```
GET /v1/cron/scheduler
```

Response: `200 OK` — `{ "running": true, "tickCount": 42 }`

### Cron Expression Format

Standard 5-field cron: `minute hour day-of-month month day-of-week`

| Expression | Meaning |
|---|---|
| `0 * * * *` | Every hour |
| `0 0 * * *` | Daily at midnight |
| `*/15 * * * *` | Every 15 minutes |
| `0 9 * * 1` | Every Monday at 9 AM |
| `0 0 1 * *` | First of every month at midnight |
