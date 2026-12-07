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
and **one** Caddyfile (repo root). If you see a second copy of any of
these, it is stale — delete it.

## Engine layout (`apps/vortex-server/src/`)

```
index.ts            Boot: env → db → migrations → seed → ctx → app → listen
app.ts              Express app: CORS, rate limits, /v1 router, public hosting, console
context.ts          AppContext — every service injected (no hidden globals)
routes/index.ts     Mounts all 33 /v1 route families
config/env.ts       Env parsing + validation
middleware/         auth (Bearer-only, CSRF-safe), validate, error, security-headers
db/                 Knex setup, query service (RBAC + policies + governor), migrations
realtime/           WebSocket hub, event bus, durable replay, Redis bridge
storage/            Local + S3/R2 drivers, presigned/multipart/TUS/chunked uploads
functions/          isolated-vm sandbox, egress firewall, quota, runtime
platform/           25 capability services + 107 routes (see below)
auth/               Email/pass, OAuth, OIDC, 2FA, sessions, QR, biometric, password security
tenant/             Multi-tenant app resolver (X-App-ID / custom domain / subdomain)
```

### Auth model

- `Authorization: Bearer <JWT>` **only**. The `x-vortex-token` fallback was
  removed for CSRF protection (custom headers can be set cross-origin via
  `fetch`/`XHR`, bypassing CORS). `bearerFrom()` in `middleware/auth.ts` is
  the single source of truth — every route family uses `requireAuth`.
- API keys (`vortex_live_…`) are accepted by `requireAuthWithApiKeys` for
  service-to-service calls.
- Platform routes (`/v1/platform`) require auth **except** phone OTP
  request/verify, which are public for the signup flow (possession of the
  phone is proven by the one-time code).

### Platform layer (`/v1/platform`)

25 services, 107 routes, all seeded into `platform_capabilities` on boot
(`PlatformCapabilityRegistry.seed()`, idempotent):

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
npm run build      # core → server → dashboard → client
npm run typecheck  # all workspaces
npm test           # vitest (118 tests; sandbox tests skip if isolated-vm unbuilt)
npm run smoke      # full e2e against embedded Postgres
```

Sandbox tests (`IsolateSandbox`, `function runtime`) skip gracefully when
the `isolated-vm` native module is not built (fresh clone without
`npm rebuild isolated-vm`) instead of failing — CI builds it via `npm ci`.
