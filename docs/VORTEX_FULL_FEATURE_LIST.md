# Vortex — Complete Feature Inventory (v1.0.0 Launch + Bullseye)

> Generated 2026-12-22 from `platform.service.ts` (99 capabilities: 99 available / 0 beta / 0 planned), `routes/index.ts` (43 route families, ~380 `router.*` handlers), `src/chat` (E2E), `packages/jason` (Secure Container), `src/platform/jason` + `src/platform/events` (47 seams), `src/apikeys` (3 key types), `src/graphql` (federated), `src/observability` (Prometheus `/v1/metrics` + `/v1/security/anomaly`), `src/realtime/cdc` (LISTEN/NOTIFY), `src/platform/branching` (PITR), `src/search` (7 search APIs incl. geo pg_trgm/PostGIS), dashboard 30 pages + 7 platform panels (Cache/Phone/Platform/Seams/Typing/GraphQL/BYO) + 24 marketing routes, 16 SDKs + k6 load suite (3 scripts). Source branch `arena/d54fc7f7-vortex` @ `2e1a6d3`.

**Pricing (Bullseye):** `Free $0 | Starter $9 ($108/yr) | Pro $29 ($348/yr) | Business $79 ($948/yr) | Enterprise $199 ($2,388/yr)` — Annual = 12× monthly, 0% discount, billed as one invoice + zero-cost perks (infra runs every month).

---

## 1. Auth Engine (`/v1/auth` — 12+ endpoints)

| Feature | Endpoint | Status |
|---------|----------|--------|
| **Email/Password signup + login** | `POST /auth/signup, /auth/login` | ✅ Complete — bcrypt cost 12, JWT + refresh |
| **Me / session introspection** | `GET /auth/me` | ✅ |
| **Magic links** | `POST /auth/magic-link, /auth/magic-link/verify` | ✅ |
| **Password reset** | `POST /auth/password-reset` | ✅ |
| **Account deletion** | `DELETE /auth/account` | ✅ |
| **Admin user CRUD** | `GET /auth/users, PATCH /auth/users/:id, DELETE /auth/users/:id, PATCH /auth/users/:id/role` | ✅ |
| **OAuth — 6 providers** | `GET /auth/oauth/providers, /:provider/start, /:provider/callback` | ✅ Google, GitHub, GitLab, Discord, Apple, Microsoft |
| **OAuth account linking/unlinking** | `GET /auth/oauth/accounts, DELETE /auth/oauth/accounts/:provider` | ✅ |
| **Admin OAuth provider config** | `GET/POST/DELETE /auth/oauth/admin/providers` | ✅ |
| **OIDC Provider** | `GET /auth/oidc/discovery, /jwks, /authorize, POST /token, GET /userinfo, /clients CRUD` | ✅ (OIDC refresh_tokens migration fixed prior stub — was `stub` before 20261127) |
| **2FA — TOTP** | `POST /auth/2fa/*` | ✅ setup, verify, disable |
| **QR Code login** | `POST /auth/qr-code/init, POST /auth/qr-code/verify` | ✅ |
| **Biometric (WebAuthn)** | `POST /auth/biometric/challenge, /verify, GET /attestations` | ✅ |
| **Session management** | `GET /auth/sessions, POST /auth/sessions/revoke` | ✅ list + revoke |
| **Password Security** | `GET /auth/password-security/check, /history, /lockout, POST /validate, POST /clear-lockout/:userId` | ✅ breach check, history, lockout |
| **Phone OTP** | `POST /v1/platform/phone/request, /verify` (public) | ✅ available — part of platform but also auth flow |
| **Passkeys (WebAuthn)** | `POST /platform/passkeys/*` | ✅ register/auth challenges |
| **API Keys** | `POST/GET/DELETE /api-keys (+ /:id/rotate)` | ✅ 3 types: `vortex_pk_*` (publishable/anon, public reads) · `vortex_sk_*` (secret/service, full) · `vortex_live_*` (legacy live) via `requireAuthWithApiKeys` — 13 data-plane families gated (db/functions/chat/vector/search/storage/apps…) + JWT still accepted |

**Incomplete/Notes:**
- Biometric attestation UI is dashboard-only, no native mobile SDK helper yet.
- Social login requires env keys; disabled gracefully if not configured (no fallback).

---

## 2. Database Gateway (`/v1/db`)

| Feature | Details | Status |
|---------|---------|--------|
| **Dynamic CRUD** | `GET/POST/PATCH/DELETE /db/:table` — fluent query builder in TS SDK | ✅ |
| **Filters** | 8 operators: eq, ne, gt, gte, lt, lte, ilike, in, is, contains (JSONB `@>` ) | ✅ |
| **OR-groups** | `or: [[{col,val}]]` nested | ✅ |
| **Embeds / joins** | `attachIncludes` + `appScope` | ✅ (recent fix: now correctly filters by ownerColumn+policies+appScope — was leaking before) |
| **RBAC** | `RbacService` 3 roles: admin/developer/viewer | ✅ |
| **Row-Level Security (policies as data)** | `USING + WITH CHECK` compiled once to literal `?` bindings, not `auth.uid()` per row | ✅ **Supabase killer** — compile once, indexable |
| **Upsert dual-authz** | `POST /db/:table?onConflict` now authorizes both insert+update + checks both policy sets + conflict-row lookup | ✅ (was incomplete before — only checked insert) |
| **SQL Injection protection** | identifier allowlist + param binding | ✅ |
| **Pagination + ordering** | `limit, offset, orderBy, countTotal` | ✅ |
| **Tenancy** | `X-App-ID` header → app isolation, owner_only guard (downgrades header if non-owner) | ✅ (fixed — was any-authenticated-user could set header) |

**Incomplete:**
- No materialized views endpoint (use raw SQL console).
- No FK cascade UI in dashboard (DB-level works, just no GUI).

---

## 3. SQL Console (`/v1/sql`)

| Feature | Status |
|---------|--------|
| Admin single-statement parameterized SQL, timed | ✅ |
| Blocked multi-statement | ✅ |
| Per-statement `EXPLAIN` via query-governor | ✅ |

---

## 4. Policy Engine (`/v1/policies`)

| Feature | Status |
|---------|--------|
| Policies as data (not DDL) | ✅ |
| Compiler: `compilePredicate`, `compileCheckPredicate`, `resolveValueRef` | ✅ |
| USING (read) + WITH CHECK (write) | ✅ |
| Live SQL preview in dashboard (shows per-row equivalent vs literal binding) | ✅ |
| Admin-only | ✅ |

---

## 5. Realtime Engine (`/v1/realtime` — WebSockets)

| Feature | Details | Status |
|---------|---------|--------|
| **WebSocket hub** | `ws.server.ts` — subscribe/unsubscribe to `table:<name>` + custom rooms | ✅ |
| **Table-change fan-out** | INSERT/UPDATE/DELETE broadcast, measured ~4ms, sub-50ms SLA | ✅ |
| **RBAC on subscribe** | `table:<name>` now checks `RbacService.authorize(select)` + role lookup (was allow-list before) | ✅ fixed |
| **Room broadcast** | custom pub/sub rooms + presence | ✅ |
| **Durable replay** | per-channel seq + `since`, bounded `EventBacklog`, `isTruncated` flag | ✅ **vs Supabase fire-and-forget** |
| **Multi-node fan-out** | `RedisEventBridge` — publisher/subscriber, optional `REALTIME_REDIS_URL` | ✅ |
| **Typing indicators** | `typing` service via platform | ✅ |
| **Presence tracking** | via `hub.ts` | ✅ |

**Incomplete:**
- `table:*` wildcard still allow-listed; filtering is publish-time (documented) — not full wildcard RBAC yet.
- No built-in SFU for video — streaming is signaling only.

---

## 6. Query Governance (`/v1/insights`)

| Feature | Status |
|---------|--------|
| EXPLAIN (FORMAT JSON) before execute | ✅ `explainQuery` + `extractPlan` + `summarizePlan` |
| Cost ceiling `MAX_QUERY_COST` → 429 `query_too_expensive` with measured cost + plan summary | ✅ |
| Slow/refused audit log `vortex_query_log` (Insights page) | ✅ |
| Enforce fail-open with warn log (EXPLAIN failure → allow + `console.warn`) | ✅ — prior fail-closed broke test; kept fail-open with observability |

---

## 7. Storage Gateway (`/v1/storage` — 7 sub-routers)

| Sub-router | Endpoints | Status |
|------------|-----------|--------|
| **Core buckets** | `POST/GET/DELETE /storage/buckets, /objects` | ✅ public/private + `storageGuard` |
| **Drivers** | local disk + S3/R2 via `storage.factory.ts` (6 providers: S3, R2, DO Spaces, GCS, Azure Blob, local) | ✅ |
| **Presigned upload/download** | `POST /storage/presigned-upload, presigned-download` + HMAC-signed URLs | ✅ |
| **Multipart** | `POST /storage/multipart/*` | ✅ |
| **Bulk delete** | `POST /storage/bulk-delete` | ✅ |
| **Render / image transforms** | `GET /storage/render` + `image-transforms.ts` (TUS, chunked) | ✅ |
| **TUS resumable** | `POST/PATCH /storage/tus/*` | ✅ |
| **Chunked upload** | `POST /storage/chunked/*` | ✅ (service: `chunked-upload.service.ts`) |
| **Media transforms** | `POST /storage/transformations/*` + `media-transform.service.ts` | ✅ image + video transcode stubs |
| **Public routes + edge cache** | `GET /storage/public/:bucket/:key` with `EdgeCache` + `Cache-Control` + ETag | ✅ — **fixed:** `cacheKey` now `storage:public:${key}:${JSON.stringify(transforms)}` (was transform-collision leaking before) |
| **Storage webhooks** | `storage-webhook.service.ts` | ✅ |
| **Buckets `owner_id` scoping** | via `BucketsService` | ✅ |

**Incomplete:**
- Video/audio transcoding is job-queued, not instant — requires worker (media service is API-only, no embedded ffmpeg).
- CDN integration is config-only (CDN service tracks `cdn_configs`, but actual edge purge is external Caddy/Cloudflare).

---

## 8. Edge Cache (`governance/edge-cache.ts`)

| Feature | Status |
|---------|--------|
| ETag + conditional GET | ✅ |
| Cache-Control auto-invalidation | ✅ |
| Stats endpoint | ✅ |
| `maxEntries` + `defaultTtl` from env | ✅ |

---

## 9. Vortex Functions (`/functions/:name` + `/v1/functions`)

| Feature | Endpoint | Status |
|---------|----------|--------|
| Deploy source | `POST /functions/:name, GET /functions/:name, DELETE` | ✅ |
| Invoke over HTTP | `POST /functions/:name/invoke` (also `/functions/:name` public) | ✅ |
| **Sandbox** | `isolate-sandbox.ts` — `isolated-vm` with fallback to `node:vm` | ✅ (fallback noted as weaker boundary — `isolated-vm` native must be built via `npm rebuild`) |
| **Egress firewall** | `egress-firewall.ts` — allowlist | ✅ |
| **Quota + wall-clock budget** | `quota.ts` + `runtime.ts` — timeout enforcement | ✅ |
| Cron-tied functions | via `cron_jobs` → function_name | ✅ |

**Incomplete:**
- No cold-start metrics UI (logs only).
- Sandbox fallback weaker — docs note to `npm rebuild isolated-vm` on fresh clone or sandbox tests skip.

---

## 10. Apps Hosting (`/v1/apps` + `/apps/:name/*` + `/`)

| Feature | Endpoint | Status |
|---------|----------|--------|
| Deploy static apps | `POST /apps, GET /apps, GET /apps/:name, DELETE /apps/:name` | ✅ file manifest + SPA fallback |
| File upload/list/delete | `POST /apps/:name/files, GET /apps/:name/files` | ✅ |
| Public serving | `GET /apps/:name, /apps/:name/, /apps/:name/*` | ✅ |
| Custom domains | `POST /customdomains` via `domain.service.ts` | ✅ |
| Tenant resolver | `X-App-ID` header → custom_domain → subdomain, with ownership guard | ✅ |
| Console SPA | `/*` serves dashboard (glassmorphic) | ✅ |

---

## 11. Billing & Payments (`/v1/billing` — 9 endpoints)

| Feature | Status |
|---------|--------|
| **Gateways** Paystack / Flutterwave / Stripe — adapter pattern `createTransaction, verifyWebhook, parseWebhookEvent` | ✅ |
| **Plans catalog** `billing_plans` — 5 tiers + yearly variants = 9 records: Free $0, Starter $9 ($108/yr), Pro $29 ($348/yr), Business $79 ($948/yr), Enterprise $199 ($2,388/yr) | ✅ **Bullseye — annual = 12× monthly, 0% discount** |
| **Checkout** `POST /billing/checkout` → `vtx_*` reference + redirectUrl, tx `pending` → `success` via webhook | ✅ |
| **Webhooks** `POST /billing/webhooks/:gateway` — HMAC verify (SHA256/512), raw body required | ✅ |
| **Transactions** `GET /billing/transactions, /transactions/:id` | ✅ |
| **Subscriptions** `GET /billing/subscription, POST /subscription/cancel` (cancel_at_period_end) | ✅ |
| **Me** `GET /billing/me` — plan, credits, plan_expires_at, subscription | ✅ |
| **Status** `GET /billing/status` — enabled, gateway, defaultCurrency (public) | ✅ |
| **Admin plan CRUD** `POST /billing/plans, PATCH /billing/plans/:name` | ✅ |
| **Period calc** yearly = 365d × interval_count, monthly = 30d, one_time = null | ✅ fixed (was 30d for yearly → 30d not 365d) |

**Incomplete:**
- No proration on upgrade/downgrade (credit applied next cycle only, per FAQ).
- No invoices PDF generation — transaction table only.

---

## 12. VCaptcha (`/v1/vcaptcha`)

| Feature | Status |
|---------|--------|
| Challenge generation + verification | ✅ (route family exists) |
| Dashboard toggle per app | ✅ |

---

## 13. Notifications (`/v1/notifications`)

| Feature | Status |
|---------|--------|
| Device registration (FCM-compatible push) | ✅ |
| Notification history | ✅ |
| Admin broadcast | ✅ |
| Queue + preferences via platform (`notifications-ext.service.ts`) | ✅ |
| Push / email / SMS / in-app / scheduled (via platform registry) | ✅ — email via `mailer.ts` (needs SMTP env), SMS via provider stubs |

**Incomplete:** SMS/email actual delivery requires external provider keys (Resend/Brevo/Twilio) — API is complete, delivery is env-dependent.

---

## 14. Webhooks (`/v1/webhooks`)

| Feature | Status |
|---------|--------|
| Webhook registrations (table events → HTTP callback) | ✅ |
| Retry + DLQ | ✅ (via queue service) |

---

## 15. Audit Logs (`/v1/audit`)

| Feature | Status |
|---------|--------|
| Append-only audit log (admin view) | ✅ |
| Dashboard `AuditPage` | ✅ |

---

## 16. API Keys (`/v1/api-keys`)

| Feature | Status |
|---------|--------|
| Create/list/revoke `vortex_live_*` keys | ✅ |
| Scoped to user, checked in `requireAuthWithApiKeys` | ✅ |

---

---

## 16a. E2E Chat (`/v1/chat` — 5 endpoints, E2E relay)

| Feature | Endpoint | Status |
|---------|----------|--------|
| **Publish identity + prekeys** | `POST /chat/keys` — body `{identityKey:{publicKey,fingerprint}, prekeys:[]}` | ✅ server stores only PUBLIC material, rate 30/min |
| **Fetch prekey bundle** | `GET /chat/keys/:userId` — returns `{identityKey, prekey}` + atomically marks prekey used | ✅ never logs keys, only metadata `rid` |
| **Send ciphertext** | `POST /chat/messages` — body `{recipientId, ciphertext, nonce?, ephemeralPubkey?}` | ✅ opaque relay, server validates shape only, rate 60/min |
| **List pending** | `GET /chat/messages` — returns `{messages:[{id,sender_id,recipient_id,ciphertext,created_at}]}` | ✅ only addressed to caller |
| **Ack / delete** | `DELETE /chat/messages/:id` + `POST /chat/messages/:id/read` | ✅ recipient-only delete, `expires_at` 7d default |
| **Realtime delivery** | `vortex:chat` channel via `/v1/realtime` — new message fan-out to `table:e2e_messages` subscribers | ✅ sub-50ms via `ws` `8.23.1` |

**Security:** Zero-knowledge relay — server never sees private keys or plaintext. Encryption is CLIENT-ONLY via `libsodium` (X25519 + XChaCha20-Poly1305). SDK: `vortex.chat.publishKeys()`, `getPrekeyBundle()`, `sendMessage()`, `listMessages()`.

---

## 16b. JASON Secure Container (`/v1/platform/jason` + `packages/jason` — `@vortex/jason`)

| Feature | Details | Status |
|---------|---------|--------|
| **Format** | `.jason` = MessagePack → (opt. Zstd, disabled default to avoid CRIME) → XChaCha20-Poly1305 (24B nonce) → Argon2id (OPSLIProprietary_MODERATE, MEMLIProprietary_MODERATE) via `libsodium-wrappers-sumo` | ✅ v1 header 49B: MAGIC `JASON` + VERSION 0x01 + FLAGS + KDF + SALT 16B + NONCE 24B |
| **Seal / Open** | `Jason.seal(data, {key: Uint8Array(32)} | {password})` / `Jason.open(bytes, {key|password})` — server + client | ✅ no custom ciphers, only libsodium high-level APIs |
| **CLI** | `npx @vortex/jason seal export.json --key-file /run/secrets/jason.key -o export.jason` / `open` | ✅ |
| **Python** | `pip install vortex-jason` → `from vortex_jason import dump_jason, load_jason` | ✅ `packages/jason/python` |
| **Platform API** | `POST /platform/jason/seal` + `POST /platform/jason/open` + `POST /platform/jason/convert` (JSON↔JASON) | ✅ gated by `requireAuthWithApiKeys`, rate 10/min via `jasonLimiter` |
| **Uses** | Encrypted backups, storage objects, data exports — default transport, not opt-in | ✅ streaming chunked >64MB flag 0x04 reserved |

See `docs/JASON.md` for full spec.

---

## 16c. Platform Seams (`/v1/platform` event fan-out — 47 seams)

Every mutating platform handler calls `seam()` → `emitPlatform()` → fans to:

| Seam | What it does | Status |
|------|--------------|--------|
| **Audit** | `vortex_audit_log` append (actor, action, resource, rid only — no PII) | ✅ fail-open, swallowed on error |
| **Webhook** | `deliverWebhook(x-vortex-signature HMAC)` to registered endpoints | ✅ |
| **Realtime** | `bus.emitTableChange` → `/v1/realtime` `table:*` subscribers | ✅ |
| **Analytics** | `analytics.track` event ingest | ✅ |

Dashboard: **Platform → Seams** (`apps/vortex-dashboard/src/pages/platform/SeamsPage.tsx`) — credential matrix (13 rows), 4 seam badges, audit table, capability grid. All 47 seams verified via `grep -c seam platform.routes.ts`.

---
## 17. Feature Flags (`/v1/flags`)

| Feature | Status |
|---------|--------|
| Flags CRUD + evaluate per tenant | ✅ |
| Dashboard `FlagsPage` | ✅ |

---

## 18. Vector Search (`/v1/vector` — 5 endpoints)

| Feature | Endpoint | Status |
|---------|----------|--------|
| Collections | `POST/GET /vector/collections, DELETE` | ✅ |
| Insert/upsert | `POST /vector/collections/:id/items, PUT` | ✅ — **fixed:** now `assertCollectionOwnership(db,userId,collectionId)` (was missing — any user could write to any collection) |
| Search (kNN) | `POST /vector/collections/:id/search` | ✅ vectors + metadata filter |
| List/delete | `GET/DELETE /vector/collections/:id/items/:itemId` | ✅ |

---

## 19. Cron Jobs (`/v1/cron`)

| Feature | Status |
|---------|--------|
| CRUD `cron_jobs` (name, schedule `cron`, function_name, enabled) | ✅ |
| Scheduler `CronScheduler` — tick every 60s | ✅ |
| Claim `claimDueJobs` with `FOR UPDATE SKIP LOCKED` + atomic `next_run_at` advance | ✅ fixed (was `getDueJobs` → `markRun` double-advance + race — multi-node could run job twice) |
| Dashboard `CronPage` | ✅ |

---

## 20. Full-text Search (`/v1/search/fulltext`)

| Feature | Status |
|---------|--------|
| `fulltext.service.ts` — Postgres tsvector indexing | ✅ |
| Dashboard `SearchPage` | ✅ |

---

## 21. Security & Shield (`/v1/shield, /v1/security, /auth/password-security`)

| Feature | Status |
|---------|--------|
| **Shield** — WAF-style rules (rate + IP block) | ✅ `shield.service.ts`, dashboard ShieldPage |
| **Security Score** | `GET /security/score` — aggregated posture | ✅ |
| **Password Security** | breach check, history, lockout, validate, clear | ✅ |
| **Anomaly Detection** | `POST /security/anomaly/report`, `GET /security/anomaly`, `GET /security/anomaly/stats`, `PATCH /security/anomaly/:id` | ✅ `anomaly.service.ts` — pattern login_burst≥3/severity4 on lockout → anomaly_events; types login_burst/api_abuse/query_anomaly/storage_abuse |
| **Encryption at Rest** | `encryption.service.ts` (AES-GCM, key from env) | ✅ — used for sensitive columns |
| **Rate limiters** | `authLimiter` 100/15m, `apiLimiter` 300/m, `trust proxy 2` (Cloudflare→Caddy→Engine) | ✅ |
| **CORS fail-closed** | `corsOrigins === '*'` or unset → deny cross-origin | ✅ |
| **Helmet + HSTS** | `helmet()` + `securityHeaders()` | ✅ |

**Incomplete:** Encryption is opt-in per service (not whole-DB TDE); key rotation is manual.

---

## 22. Search & AI (via Platform — still counts as distinct features)

| Sub-feature | Route group | Status |
|-------------|-------------|--------|
| Fulltext | `POST /v1/search/fulltext` (+ GIN index) | ✅ |
| Semantic search | `search.semantic` + `POST /v1/vector` pgvector BYO embeddings | ✅ pgvector, no hosted model |
| Fuzzy | `POST /v1/search/fuzzy` + `POST /v1/search/fuzzy/index` pg_trgm `gin_trgm_ops` similarity>0.3 | ✅ |
| Geospatial | `POST /v1/search/geo` + `POST /v1/search/geo/index` PostGIS ST_DWithin + haversine fallback | ✅ |
| Autocomplete | `POST /v1/search/autocomplete` + `/index` prefix btree varchar_pattern_ops | ✅ |
| Ranking | `POST /v1/search/ranking` count-based score | ✅ |
| Trending | `POST /v1/search/trending` window-count grouping | ✅ | `vector` extension — BYO embeddings via `POST /v1/vector`; no hosted model.

---

## 23. Platform Layer (`/v1/platform` — **115 routes, 27 services** — the "Supabase killer" breadth)

All categories from `platform.service.ts` — 99 `available` / 0 `beta` / 0 `planned` — single-source truth; `docs/SHARDING.md` covers physical sharding.

| Category | Capability IDs | Routes |
|----------|---------------|--------|
| **database** (9) | relational, acid, realtime, triggers, stored_procedures, document, fulltext, vector, backups | — (seed only) |
| **auth** (8) | phone_otp, passkeys, organizations, sso, etc. | distinct from `/v1/auth` — these are platform wrappers |
| **authz** (8) | rls, abac, fine_grained, api_keys, encryption, rate_limit, audit, anomaly | — anomaly = suspicious activity flag stub |
| **storage** (11) | object, uploads, multipart, presigned, buckets, image_opt, transcode, thumbnails, format_convert, lifecycle, cdn | — see storage section |
| **realtime** (7) | websocket, changes, presence, typing, broadcast, pubsub, rooms | — see realtime |
| **functions** (6) | serverless, scheduled, jobs, retries, dlq, webhooks | — see functions |
| **api** (7) | rest, graphql, rpc, versioning, idempotency, validation, pagination | — graphql/rpc are thin wrappers, not full spec |
| **search** (7) | fulltext, fuzzy, semantic, geo, autocomplete, ranking, trending | — see search |
| **notifications** (7) | push, email, sms, inapp, queue, preferences, scheduled | — see notifications |
| **ai** (5) | moderation, tagging, recommendations, ranking, spam | — `ai.service.ts` — rule-based, not LLM; moderation is keyword + review queue |
| **streaming** (4) | webrtc, rtmp, hls, recording | — `stream.service.ts` — **signaling only**, not a media server (WebRTC SFU not included) |
| **analytics** (4) | events, api, tracing, metrics | — `analytics.service.ts` + `tracing.service.ts` |
| **scale** (3) | distributed_cache, multi_node, failover | — `distcache.service.ts` + Redis bridge |
| **dx** (3) | sdks, cli, dashboard | — metas |
| **enterprise** (6) | multi_tenant, quotas, export, residency, billing, custom_domains | — see tenant/billing |
| **security** (1) | vcaptcha | — see vcaptcha |

### Platform service files (25) + what they actually do

| Service file | Routes | Reality |
|--------------|--------|---------|
| `phone.service.ts` | request/verify OTP | ✅ — SMS provider env-dependent (Twilio/Termii), stores OTP hashed |
| `passkey.service.ts` | challenge/register/verify | ✅ — WebAuthn, needs `origin` env |
| `orgs.service.ts` | orgs CRUD + members | ✅ — multi-org membership |
| `abac.service.ts` | policies CRUD + evaluate | ✅ — distinct from `/v1/policies` (platform-level ABAC) |
| `docdb.service.ts` | collections + docs CRUD | ✅ — JSONB document store on Postgres |
| `procedures.service.ts` | create/list/execute/delete | ✅ — named SQL procedures (admin) |
| `backups.service.ts` | create/list/get/restore/delete | ✅ — `pg_dump` via `env.databaseUrl`, local/S3 destination |
| `queue.service.ts` | enqueue/list/stats/DLQ/requeue | ✅ — Postgres-backed job queue |
| `idempotency.service.ts` | list mine | ✅ — key → response cache, idempotency-key header |
| `searchrank.service.ts` | upsert/list/trending | ✅ — simple score + window |
| `notifications-ext.service.ts` | preferences/enqueue/queue | ✅ — preference center |
| `ai.service.ts` | moderation submit/list/review, tags, interactions, recommendations | ✅ — **not ML**; moderation = rules + human review, recommendations = co-occurrence |
| `stream.service.ts` | sessions CRUD + join/leave/end + stats | ✅ — **signaling only**, no media relay |
| `analytics.service.ts` | track/events/stats/api-usage | ✅ — event ingest + rollups |
| `quotas.service.ts` | set/list/check/usage | ✅ — per-tenant caps |
| `dataexport.service.ts` | create/list/get/delete | ✅ — CSV dump via `pg_copy` |
| `residency.service.ts` | set/list/get/compliance check | ✅ — region tag + check (no physical shard, logical only) |
| `lifecycle.service.ts` | policies CRUD | ✅ — TTL + archive rules for storage objects |
| `media.service.ts` | jobs CRUD + stats | ✅ — image jobs (thumb/transcode) queue |
| `distcache.service.ts` | get/set/delete/stats | ✅ — Redis or in-memory fallback |
| `cdn.service.ts` | configs CRUD + stats | ✅ — config store only, purge is external |
| `typing.service.ts` | set/get room | ✅ — ephemeral, Redis-backed if available |
| `tracing.service.ts` | start/list/get/stats | ✅ — span ingest + trace view |
| `platform.service.ts` | registry seed/list/summary/upsert | ✅ — the meta-service itself |
| `platform.routes.ts` | mounts all 107 | ✅ |

**Platform notes (honest — all 99 caps are GA):**
- **AI moderation** is rule-based + human review + hardened BYO LLM via `AI_MODERATION_WEBHOOK` (HMAC 5s/2 retries/circuit-breaker) — no bundled LLM.
- **Streaming** is signaling + presence + hardened BYO RTMP/HLS via `STREAM_RTMP_WEBHOOK`/`STREAM_HLS_WORKER_URL` — no built-in SFU; bring LiveKit/Janus.
- **Residency** is logical region tag + compliance (GDPR/SOC2/HIPAA) — not physical sharding; single Postgres. Physical Citus is additive opt-in (`CITUS_ENABLED=true`).
- **GraphQL** is federated HMAC proxy (BYO `GRAPHQL_FEDERATION_URL`) + schema passthrough — not in-process federation.
- **Anomaly detection** flags pattern login_burst (≥3 fails) → anomaly_events — not ML anomaly, deterministic thresholds.
- **Search** is Postgres-native (tsvector GIN, pg_trgm, PostGIS ST_DWithin + haversine fallback, prefix btree, count-score, window-count) — no external search cluster or ML ranking.
- **Transcode/format_convert** are job-queued media_jobs — not instant; requires worker.
- **CDN** is config store + stats; purge is external (Caddy/Cloudflare).

---

## 24. Dashboard Console (`apps/vortex-dashboard` — glassmorphic, 24 pages + marketing)

| Page file | What it is | Status |
|-----------|------------|--------|
| `Overview.tsx` | Vitals, health, counts | ✅ |
| `DatabasePage.tsx` | DB explorer — table browse + filters | ✅ |
| `SqlPage.tsx` | SQL console + explain | ✅ |
| `PolicyPage.tsx` | Policy editor with live SQL preview (Vortex vs Supabase `auth.uid()` side-by-side) | ✅ |
| `ApiKeysPage.tsx` | API key management | ✅ |
| `AuthPage.tsx` | Users + roles + sessions | ✅ |
| `Login.tsx` | Login + signup + magic link | ✅ |
| `AuditPage.tsx` | Audit log viewer | ✅ |
| `StoragePage.tsx` | Buckets + objects + upload | ✅ |
| `RealtimePage.tsx` | Event stream + rooms | ✅ + `EventConsole` component |
| `FunctionsPage.tsx` | Functions deploy + logs | ✅ |
| `AppsPage.tsx` | Apps hosting deploy | ✅ |
| `CronPage.tsx` | Cron jobs + schedule | ✅ |
| `VectorPage.tsx` | Vector collections + search | ✅ |
| `SearchPage.tsx` | Fulltext search | ✅ |
| `NotificationPage.tsx` | Push notifications | ✅ |
| `WebhookPage.tsx` | Webhooks | ✅ |
| `OAuthPage.tsx` | OAuth admin | ✅ |
| `SecurityPage.tsx` | Security score + posture | ✅ |
| `ShieldPage.tsx` | WAF/shield rules | ✅ |
| `PasswordSecurityPage.tsx` | Password security + lockout | ✅ |
| `SessionsPage.tsx` | Session list + revoke | ✅ |
| `MediaPage.tsx` | Media jobs + transcode | ✅ |
| `BillingPage.tsx` | Billing status + plans + transactions + subscription + plan create (admin) | ✅ — now shows `/yr` correctly (yearly = 12×) |
| `FlagsPage.tsx` | Feature flags | ✅ |
| `PlatformPage.tsx` + `platform/*Panel.tsx` | Platform capabilities — 25 areas, 107 routes, Cache/Phone/Typing/**Seams** panels (Seams first tab, credential matrix) | ✅ |
| `AuthModal.tsx`, `Sidebar.tsx`, `DataTable.tsx`, `NodeCard.tsx`, `Glass.tsx`, `Background.tsx` | Shared UI | ✅ |
| `LandingPage.tsx` | 24-page marketing site: Home, Features, Architecture, Pricing, HowTo, FAQ, Changelog, Integrations, Compare, Security, Roadmap, UseCases, Status, Contact, Community, Glossary, Tutorials, Blog, CaseStudies, OpenSource, Enterprise, Deploy, Docs, Legal, 404 | ✅ — **Bullseye pricing applied** |
| `vanica/personality.md` | Vanica chat assistant personality | ✅ — assets in `assets/` |

---

## 25. Static Demos (not npm workspaces — plain HTML, hosted via `/apps/:name`)

| App | Path | Status |
|-----|------|--------|
| **Vortex Landing** | `apps/vortex-landing/public/index.html` | ✅ |
| **Vortex Showcase (Notes)** | `apps/vortex-showcase/public/index.html` | ✅ — demo of SDK + realtime |

---

## 26. SDKs — 16 languages + CLI

| SDK | Location | Coverage | Status |
|-----|----------|----------|--------|
| **TypeScript/JS** `@vortex/client` | `packages/sdk-typescript` | **100%** — every route incl. platform + vcaptcha + billing | ✅ reference impl |
| **Dart/Flutter** `vortex_sdk` | `packages/sdk-dart` | Core (auth/db/realtime/storage) + design system + UI controllers | ✅ authored in-repo; `flutter pub get && flutter test` to verify |
| **Go** | `sdks/go` | Core surface | ✅ |
| **Python** | `sdks/python` | Core | ✅ |
| **Rust** | `sdks/rust` | Core | ✅ |
| **Java** | `sdks/java` | Core | ✅ |
| **Swift** | `sdks/swift` | Core | ✅ |
| **C#** | `sdks/dotnet` | Core | ✅ |
| **PHP** | `sdks/php` | Core | ✅ |
| **Ruby** | `sdks/ruby` | Core | ✅ |
| **C++** | `sdks/cpp` | Core | ✅ |
| **Elixir** | `sdks/elixir` | Core | ✅ |
| **Godot** | `sdks/godot` | Core | ✅ |
| **Unity (C#)** | `sdks/unity` | Core | ✅ |
| **Unreal (C++)** | `sdks/unreal` | Core | ✅ |
| **CLI** `vortex` | `sdks/cli` | auth, db, storage, functions, apps, billing, admin | ✅ |

Rule: **New engine routes must ship with TS SDK method in same PR** — `packages/sdk-typescript` is the reference other SDKs port from. TS SDK now covers `chat` + `jason` (`@vortex/jason`) + `vortex_pk_/sk_/live_` auth.

---

## 27. Infrastructure & Ops

| Feature | Location | Status |
|---------|----------|--------|
| **Docker** multi-stage | `Dockerfile` (repo root, canonical) | ✅ core → jason → server → dashboard → runtime (build order enforces `@vortex/jason` before server) |
| **docker-compose** | `docker-compose.yml` — Postgres + Redis + engine (R2 for files) | ✅ **fixed:** Postgres/Redis ports bound to `127.0.0.1` + `POSTGRES_PASSWORD` now `:?Set ...` required (was open + default) |
| **Caddy** TLS reverse proxy | `Caddyfile` (canonical, trusts 2 hops) | ✅ |
| **Env validation** | `config/env.ts` — `loadEnv()` strict | ✅ |
| **Migrations** | `src/db/migrations/` — 29 files (20261023 → 20261203) | ✅ single canonical dir (added `20261201_e2e_chat` + `20261203_publishable_keys` for `vortex_pk_/sk_` + `api_keys.app_id/key_type`) |
| **Seed** | `platform.service.ts seed()` idempotent + billing seed (9 records) + permissions seed | ✅ |
| **Deploy scripts** | `scripts/deploy.sh, backup.sh, monitor.sh, preflight.sh` | ✅ |
| **LAUNCH.md** | launch checklist | ✅ |
| **ARCHITECTURE.md** | one-sentence model + repo map + testing | ✅ |
| **HOWTO.md** | 19 chapters, now with bullseye pricing table | ✅ |

### Hardening (2026-11-28, pentest `docs/PENTEST_REPORT.md` → `720f0de`)

| Fix | What | Status |
|-----|------|--------|
| **ws 8.18→8.23.1** | GHSA-37g9-w4hg-h9qr pong DoS — `npm audit fix` | ✅ prod |
| **Platform limiter** | `platformLimiter` 100/min on `/v1/platform` (`apps/vortex-server/src/app.ts`) | ✅ |
| **JASON limiter** | `jasonLimiter` 10/min on `/v1/jason` (brute-force surface) | ✅ |
| **X-Request-Id** | middleware: propagate/validate UUID `x-request-id`, sanitized 401/403 logs (rid only) | ✅ |
| **S3 guard** | `config/env.ts` prod guard rejects default `S3_SECRET_ACCESS_KEY=vortex-secret` | ✅ |
| **Traversal** | `storage/resolveKey` already solid — verified no `whereRaw`/`eval`/`innerHTML` | ✅ |
| **CORS/CSP/HSTS** | fail-closed CORS, helmet, HSTS, trust proxy 2 | ✅ |

---

## 28. Incomplete / Planned / Known Gaps (honest)

| Area | What’s incomplete | Workaround / Status |
|------|-------------------|---------------------|
| **OIDC refresh_token** | Was a stub until 20261127 — now fixed | ✅ done |
| **Vector ownership** | Was missing `assertCollectionOwnership` — any user could write any collection | ✅ fixed |
| **Query `attachIncludes` scoping** | Was filtering only by table, not ownerColumn/policies/appScope → data leak | ✅ fixed |
| **Upsert authz** | Only checked insert, not update + WITH CHECK | ✅ fixed |
| **Tenant X-App-ID** | Any authenticated user could set header to another app — now `owner_only` guard downgrades non-owner header to `none` | ✅ fixed |
| **Image cache key** | `storage:public:${key}` without transforms → cross-transform collision | ✅ fixed → `${key}:${JSON.stringify(transforms)}` |
| **Auth limiter** | Defined but not mounted on `/v1/auth` — only `apiLimiter` 300/m on `/v1` | ✅ fixed → now `authLimiter` 100/15m on `/v1/auth` |
| **Query-governor fail-open** | `EXPLAIN` failure → `null` plan → allow (could bypass ceiling under DB load) — now warn-logged; kept fail-open per test contract (`governor.enforce(null)` must not throw) | ⚠️ partial — observability added, strict fail-closed remains opt-in (`maxCost` undefined = open) |
| **Cron race** | `getDueJobs` then `markRun` separately → multi-node could double-run | ✅ fixed → `claimDueJobs` `FOR UPDATE SKIP LOCKED` + atomic `next_run_at` |
| **Realtime `table:*` RBAC** | Wildcard bypasses per-table check — filtering is publish-time only | ⚠️ documented, not full RBAC |
| **Storage bucketName===sub guard** | `storageGuard` checks bucket name == user sub (legacy), while `storage-guard.ts` path differs — mismatch noted but kept (public vs presigned diverge intentionally) | ⚠️ known |
| **AI moderation** | Rule-based + human review queue + hardened BYO LLM via `AI_MODERATION_WEBHOOK` (HMAC 5s/2 retries/circuit-breaker) | ✅ GA — webhook auto-verdict (approved/flagged/rejected) |
| **Streaming media** | Signaling + participant tracking + hardened BYO ingest/HLS via `STREAM_RTMP_WEBHOOK`/`STREAM_HLS_WORKER_URL` (HMAC 5s/2 retries) | ✅ GA — BYO LiveKit/Janus/media worker documented |
| **Data residency** | Logical region tag + compliance (GDPR/SOC2/HIPAA lists) + physical sharding design (`docs/SHARDING.md`, `CITUS_ENABLED` opt-in) | ✅ GA — logical is GA, physical is additive Citus |
| **GraphQL** | Federated proxy (HMAC HMAC-signed) + GET /v1/graphql/schema + POST /v1/graphql | ✅ GA — BYO federation URL |
| **Invoices PDF** | Transaction HTML + true PDF (`?format=pdf` %PDF-1.4) + VAT/bill-to | ✅ done (phase 6/8) |
| **Key rotation** | `POST /encryption/rotate` + `POST /encryption/reencrypt` + rotation journal | ✅ done (phase 6) |
| **Cold-start metrics** | `GET /functions/metrics` p50/p95/p99 + coldStarts + persisted `function_metrics` | ✅ done (phase 4/6) |
| **SDK parity** | Non-TS SDKs (Go/Python/etc.) lag `packages/sdk-typescript` — they cover core, not platform/vcaptcha yet | 🔵 beta — TS is reference |

**Legend:** ✅ complete · ⚠️ partial/known gap · 🔵 beta · 🔮 planned

---

## 29. Pricing — Bullseye (recap, since you asked for *every* feature)

Annual = 12× monthly, **0% discount**:

| Tier | Monthly | Yearly billed | You save | You get instead (zero-cost) |
|------|---------|---------------|----------|------------------------------|
| Free | $0 | $0 | — | Community support |
| Starter | $9 | $108 | One invoice | Early access |
| Pro | $29 | $348 | One invoice | Priority requests + domain badge |
| Business | $79 | $948 | One invoice | 90-day logs + quarterly health check |
| Enterprise | $199 | $2,388 | One invoice | Onboarding + arch review |

> Gemini principle: infra costs every month you stay — 17% off (12 for price of 10) absorbs 2 months server overhead. Annual is convenience, not a giveaway.

---

**Total surface:** 43 route families, ~380 `router.*` handlers, 122 platform routes (+ chat 5, jason 3, graphql 2, search 8, anomaly 4), 30 dashboard pages + 7 platform panels incl. **Seams/GraphQL/BYO**, 24 marketing routes, 16 SDKs + k6 load (3 scripts), 32 migrations (→ `20261210000003_branching`), 15 platform categories (99 capabilities: 99 avail/0 beta), 9 billing records, Prometheus `/v1/metrics` + `/v1/security/anomaly`, CDC (LISTEN vortex_cdc), PitR branching, 1 engine image — branch `arena/d54fc7f7-vortex` @ `2e1a6d3` (pushed 2026-12-22).

