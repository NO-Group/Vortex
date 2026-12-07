# SDK Parity Roadmap — Vortex Bullseye

> TS reference (`packages/sdk-typescript`) is 100% — every new route ships with TS method in same PR (enforced). Other SDKs are community-contributed and lag.

## Current coverage

| SDK | Location | Routes covered | Gap |
|-----|----------|----------------|-----|
| **TS/JS** | `packages/sdk-typescript` | 100% (all 33 families + platform 107 + vcaptcha) | — reference |
| **Dart** | `packages/sdk-dart` | Core auth/db/realtime/storage + DS | Needs platform, billing, api-keys, functions metrics |
| **Go/Python/Rust/Java/Swift/C#/PHP/Ruby/C++/Elixir/Godot/Unity/Unreal/CLI** | `sdks/*` | Core (auth/db/storage/functions/apps/billing/admin) | Missing: platform 107, vcaptcha, billing proration/invoices, api-keys rotate, encryption rotate |

## New TS methods added this phase (others should port)

| Method | Route | Added |
|--------|-------|-------|
| `billing.getProration(planName)` | `GET /v1/billing/proration?planName=` | Phase 3 |
| `billing.getInvoice(id, format?)` | `GET /v1/billing/invoices/:id` | Phase 3 |
| `billing.checkout({prorate:true})` | `POST /v1/billing/checkout` + prorate | Phase 3 |
| `apiKeys.rotate(id)` | `POST /v1/api-keys/:id/rotate` | Phase 4 |
| `functions.metrics(name?)` | `GET /v1/functions/metrics` | Phase 4 |

## Porting template (Go example)

```go
func (c *Client) GetProration(planName string) (*Proration, error) {
  return do[Proration](c, "GET", "/v1/billing/proration?planName="+url.QueryEscape(planName), nil)
}
func (c *Client) GetInvoice(id string) (*Invoice, error) {
  return do[Invoice](c, "GET", "/v1/billing/invoices/"+id, nil)
}
func (c *Client) RotateApiKey(id string) (*ApiKey, error) {
  return do[ApiKey](c, "POST", "/v1/api-keys/"+id+"/rotate", nil)
}
func (c *Client) FunctionMetrics(name string) (*FunctionMetrics, error) {
  q := ""; if name != "" { q = "?name="+url.QueryEscape(name) }
  return do[FunctionMetrics](c, "GET", "/v1/functions/metrics"+q, nil)
}
```

## Acceptance per SDK

- Add type structs (`Proration`, `Invoice`, `FunctionMetrics`)
- Wire 4 methods above + existing `checkout prorate` param
- `go test ./...` / `pytest` / `cargo test` passes
- Update `sdks/*/README.md` coverage table

Track in GitHub issues: `sdk-parity-billing`, `sdk-parity-ops`.
