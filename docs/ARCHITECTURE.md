# Vortex Architecture

Vortex is an all-in-one Backend-as-a-Service: one engine, one dashboard,
one SDK import — a full app (auth, database, realtime, storage, functions,
hosting, billing, and the platform layer) without stitching together
multiple backends.

## The one-sentence model

```
Developer app ──▶ VortexClient (one import) ──▶ Vortex Engine (:8080)
                                                      ├── Postgres (data)
                                                      ├── Redis (optional fan-out)
                                                      └── R2 / local disk (files)
```

## Repository map

| Path | What it is | Canonical? |
|---|---|---|
| `apps/vortex-server` | The engine (Express + Knex + `ws`) | ✅ |
| `apps/vortex-dashboard` | Admin console (React + Vite), served by the engine at `/` | ✅ |
| `apps/vortex-landing`, `apps/vortex-showcase` | Static HTML demos (not npm workspaces) | ✅ |
| `packages/vortex-core` | Shared types + wire protocol + brand tokens | ✅ |
| `packages/sdk-typescript` | TS/JS SDK (`@vortex/client`) — 100% of engine API | ✅ |
| `packages/sdk-dart` | Dart/Flutter SDK + design system | ✅ |
| `sdks/*` | 14 community SDKs (Go, Python, Rust, …) + CLI | ✅ |
| `Dockerfile`, `Caddyfile` | Canonical image + reverse proxy | ✅ |
| `docker-compose.yml` | Postgres + Redis + engine | ✅ |

There is exactly **one** migrations directory
(`apps/vortex-server/src/db/migrations`), **one** Dockerfile (repo root),
and **one** Caddyfile (repo root) + `packages/jason` (`@vortex/jason`). If you see a second copy of any of
these, it is stale — delete it.

## Engine layout (`apps/vortex-server/src/`)

```
index.ts            Boot: env → db → migrations → seed → ctx → app → listen
app.ts              Express app: CORS, rate limits, /v1 router, public hosting, console
context.ts          AppContext — every service injected (no hidden globals)
routes/index.ts     Mounts all 36 /v1 route families (incl. `chat` + `jason` + `auth` 12+ endpoints)
config/env.ts       Env parsing + validation
middleware/         auth (Bearer-only, CSRF-safe), validate, error, security-headers
db/                 Knex setup, query service (RBAC + policies + governor), migrations
realtime/           WebSocket hub, event bus, durable replay, Redis bridge
storage/            Local + S3/R2 drivers, presigned/multipart/TUS/chunked uploads
functions/          isolated-vm sandbox, egress firewall, quota, runtime
platform/           27 capability services + 115 routes (see below)
auth/               Email/pass, OAuth, OIDC, 2FA, sessions, QR, biometric, password security
tenant/             Multi-tenant app resolver (X-App-ID / custom domain / subdomain)
chat/               E2E relay — identity keys, prekeys, opaque ciphertext (zero-knowledge)
packages/jason/     Secure Container — MessagePack+Zstd+XChaCha20+Argon2id (libsodium-sumo)
```

### Auth model

- `Authorization: Bearer <JWT>` **only**. The `x-vortex-token` fallback was
  removed for CSRF protection (custom headers can be set cross-origin via
  `fetch`/`XHR`, bypassing CORS). `bearerFrom()` in `middleware/auth.ts` is
  the single source of truth — every route family uses `requireAuth`.
- API keys — 3 types: `vortex_pk_` (publishable/anon → public reads, anon role), `vortex_sk_` (secret/service → full, service role), `vortex_live_` (legacy live → apikey role). All via `requireAuthWithApiKeys(db,jwt)` on 16 files: `db/*`, `functions`, `chat`, `vector`, `search`, `storage/*`, `platform/*`, `jason`. JWT still accepted. See `apps/vortex-server/src/apikeys/apikey.service.ts` + migration `20261203000001_publishable_keys`.
- `X-Request-Id` middleware (`src/app.ts`): generates `randomUUID()` if missing/invalid, validates `^[0-9a-f-]{36}$`, echoes via `x-request-id` header, sanitizes 401/403 logs to `{path,code,rid}` only.
- Platform routes (`/v1/platform`) require auth **except** phone OTP
  request/verify, which are public for the signup flow (possession of the
  phone is proven by the one-time code).

### Platform layer (`/v1/platform`)

30 services (27 + branching + graphql + BYO-webhook), 122 routes, all seeded into `platform_capabilities` on boot
(`PlatformCapabilityRegistry.seed()`, idempotent) — 99 caps: 99 avail / 0 beta:

| Area | Routes |
|---|---|
| Capabilities | list / summary / upsert (admin) |
| Phone OTP | request / verify (public) / list mine |
| Passkeys | register challenge / auth challenge / register / verify / list / delete |
| Orgs | CRUD + members (add / role / remove) |
| ABAC | policies CRUD + evaluate |
| DocDB | collections + documents CRUD |
| Procedures | create / list / execute / delete |
| Backups | create / list / get / restore / delete |
| Queue | enqueue / list / stats / DLQ / requeue |
| Idempotency | list mine |
| Search rank | upsert / list / trending |
| Search geo | geo radius PostGIS + haversine |
| Search fuzzy | pg_trgm similarity + GIN trigram index |
| Search autocomplete | prefix btree varchar_pattern_ops |
| Search ranking | count-based score ranking |
| Search trending | window-count trending |
| Security anomaly | report / list / stats / resolve |
| Search fulltext | fulltext GIN index + tsvector |
| Notifications ext | preferences / enqueue / queue |
| AI | moderation submit/list/review, tags, interactions, recommendations |
| Streaming | sessions CRUD + join/leave/end + stats |
| Analytics | track / events / stats / api-usage |
| Quotas | set / list / check / usage |
| Data export | create / list / get / delete |
| Residency | set / list / get / compliance check |
| Lifecycle | policies CRUD |
| Media | jobs CRUD + stats |
| Cache | get / set / delete / stats |
| CDN | configs CRUD + stats |
| Typing | set / get room |
| Tracing | start / list / get / stats |
| Branching/PITR | branches create/list/get/delete + timeline |
| GraphQL | POST /v1/graphql (federated HMAC) + GET /v1/graphql/schema |
| BYO Webhook | hardened dispatch (HMAC, 5s, 2 retries, circuit-breaker) for AI + streaming |
| Metrics | GET /v1/metrics (Prometheus) + CDC/graphQL/realtime counters |

### Platform seams (47)

Every mutating `platform.routes.ts` handler calls `seam()` → `emitPlatform()` (`src/platform/events.ts`) which fans to 4 sinks: `vortex_audit_log` append, `deliverWebhook(x-vortex-signature)`, `bus.emitTableChange` → `ws` `/v1/realtime`, `analytics.track`. Fail-open (swallowed) so platform writes never break on audit/webhook failure. Verified `grep -c seam` = 47. Dashboard `Platform → Seams` shows credential matrix + audit.

### Chat + JASON

- **Chat** (`src/chat`): E2E relay only — server stores public keys + opaque ciphertext, never plaintext. Rate: `keyLimiter` 30/m + `msgLimiter` 60/m.
- **JASON** (`packages/jason` + `src/platform/jason`): 49B header (MAGIC JASON + VERSION + FLAGS + KDF + SALT 16B + NONCE 24B + CIPHERTEXT). Raw key (32B) or Argon2id password. `jasonLimiter` 10/m.

### Hardening (pentest `docs/PENTEST_REPORT.md` → `720f0de`)

- `ws` 8.18→8.23.1 (`GHSA-37g9-w4hg-h9qr`), `platformLimiter` 100/m, `jasonLimiter` 10/m, `X-Request-Id`, S3 prod guard, sanitized logs.

The TypeScript SDK mirrors this 1:1 as `vortex.platform.*`
(`packages/sdk-typescript/src/platform.ts`).

## SDK coverage

| SDK | Location | Coverage |
|---|---|---|
| TypeScript (`@vortex/client`) | `packages/sdk-typescript` | 100% — every route family incl. platform + vcaptcha |
| Dart (`vortex_sdk`) | `packages/sdk-dart` | Core (auth/db/realtime/storage) + design system |
| Go, Python, Rust, Java, Swift, C#, PHP, Ruby, C++, Elixir, Godot, Unity, Unreal, CLI | `sdks/*` | Core surface (auth/db/storage/functions/apps/billing/admin) |

Rule: **new engine routes must ship with a TypeScript SDK method in the
same PR.** `packages/sdk-typescript` is the reference implementation other
SDKs port from.

## Deployment

```
Internet ──▶ Cloudflare (WAF/CDN) ──▶ Caddy (TLS) ──▶ Engine :8080
                                                        ├── /v1/*   API
                                                        ├── /apps/* hosted apps
                                                        ├── /functions/* invocations
                                                        └── /*       console (SPA)
```

- `docker-compose.yml` — Postgres + Redis + engine (R2 for files).
- `Dockerfile` — multi-stage build: core → server → dashboard → runtime.
- `Caddyfile` — trusts exactly 2 proxy hops (Cloudflare → Caddy → engine).
- `scripts/deploy.sh`, `backup.sh`, `monitor.sh`, `preflight.sh` — ops.

## Testing

```bash
npm run build      # core → jason → server → dashboard → client
npm run typecheck  # all workspaces
npm test           # vitest (118 tests; sandbox tests skip if isolated-vm unbuilt)
npm run smoke      # full e2e against embedded Postgres
```

Sandbox tests (`IsolateSandbox`, `function runtime`) skip gracefully when
the `isolated-vm` native module is not built (fresh clone without
`npm rebuild isolated-vm`) instead of failing — CI builds it via `npm ci`.
