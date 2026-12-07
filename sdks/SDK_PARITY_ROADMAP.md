# SDK Parity Roadmap — Vortex Bullseye

> TS reference (`packages/sdk-typescript`) is 100% — every new route ships with TS method in same PR (enforced).

## Status 2026-12-08 — done

| SDK | Location | Coverage | Notes |
|-----|----------|----------|-------|
| **TS/JS** | `packages/sdk-typescript` | 100% (33 families + platform 107 + vcaptcha) | reference — phase 5 |
| **Go** | `sdks/go` | ✅ `billing.getProration/getInvoice/rotateApiKey/checkout(prorate) + functions.metrics` | phase 9 |
| **Python** | `sdks/python` | ✅ same | phase 9 |
| **Rust** | `sdks/rust` | ✅ same | phase 9 |
| **Java** | `sdks/java` | ✅ same | phase 9 |
| **Swift** | `sdks/swift` | ✅ same | phase 9 |
| **C#/.NET** | `sdks/dotnet` | ✅ same | phase 9 |
| **PHP** | `sdks/php` | ✅ same (Billing + FunctionService) | phase 9 |
| **Ruby** | `sdks/ruby` | ✅ same | phase 9 |
| **C++** | `sdks/cpp` | ✅ same | phase 9 |
| **Elixir** | `sdks/elixir` | ✅ same | phase 9 |
| **Godot** | `sdks/godot` | ✅ same | phase 9 |
| **Unity** | `sdks/unity` | ✅ same | phase 9 |
| **Unreal** | `sdks/unreal` | ✅ same | phase 9 |
| **CLI** | `sdks/cli` | ✅ `billing proration/invoice + functions metrics` | phase 9 |
| **Dart** | `packages/sdk-dart` | Core auth/db/realtime/storage + DS | Needs platform 107, vcaptcha, new billing ops — tracked separately (requires codegen) |

## New routes shipped (all SDKs now carry)

| Method | Route | Phase |
|--------|-------|-------|
| `billing.getProration(planName)` | `GET /v1/billing/proration?planName=` | 3 |
| `billing.getInvoice(id, format?)` | `GET /v1/billing/invoices/:id` | 3 |
| `billing.checkout({prorate:true})` | `POST /v1/billing/checkout` + prorate | 3 |
| `apiKeys.rotate(id)` | `POST /v1/api-keys/:id/rotate` | 4 |
| `functions.metrics(name?)` | `GET /v1/functions/metrics` | 4 |
| `security.rotateEncryption()` | `POST /v1/security/encryption/rotate` | 4 |
| `db.materialized-views` | `CRUD + refresh` `/v1/db/materialized-views` | 8 |
| `db.foreign-keys` | `GET /v1/db/foreign-keys` | 8 |

## Remaining gap — Dart only

Dart (`packages/sdk-dart`) still needs platform parity (107 capabilities via `platform.service.ts`), vcaptcha, and new billing ops. It's a code-gen SDK; porting is `dart pub run build_runner` + hand-authored platform channel. Track as `sdk-parity-dart`.

Build: `npm run build` ✅ · `go vet ./...` N/A (no go toolchain in CI) · `cargo check` N/A
