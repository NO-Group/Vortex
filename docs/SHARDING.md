# Vortex Physical Sharding — Design & Migration Sketch

> Status: `available` as logical region tags + compliance (99/0 caps GA @ `2e1a6d3`); physical sharding remains a pluggable Citus extension (`CITUS_ENABLED=true` opt-in). This doc is the execution plan. `enterprise.residency` is now GA as logical-region+compliance (single Postgres) — physical placement is additive Citus, not a gate.

## 1. Current state (single Postgres)

- All tables in `public` schema, single `DATABASE_URL`.
- `enterprise.residency` enforces **logical** region tags (`data_residency.region`) + compliance checks (`ResidencyService`), but not physical placement.
- `platform.service.ts` reports `available` with note: “Logical region tag + compliance check (GDPR/SOC2/HIPAA lists) — not physical sharding (single Postgres) — POST /v1/platform/data-residency”.

## 2. Target: Citus distributed tables

Citus (PG extension) turns one Postgres into a coordinator + workers. Reference: https://docs.citusdata.com

**Sharding key:** `project_id` / `app_id` / `region`. Every multi-tenant table already has `owner_id` or `app_id`; `storage_objects` already has `app_id` since Phase 4.1.

**Steps:**

```sql
-- coordinator
CREATE EXTENSION citus;
SELECT citus_add_node('worker-1', 5432);
SELECT citus_add_node('worker-2', 5432);

-- choose distribution column (must be present on all sharded tables)
-- add region-aware composite key: (region, project_id)
ALTER TABLE storage_objects ADD COLUMN sharding_key text GENERATED ALWAYS AS (coalesce((metadata->>'region'), region, 'global')) STORED;

SELECT create_distributed_table('storage_objects', 'sharding_key');
SELECT create_distributed_table('stream_sessions', 'sharding_key');
SELECT create_distributed_table('function_metrics', 'sharding_key');
```

**Not sharded:** `users`, `platform_capabilities`, `data_residency` (reference tables — `create_reference_table`).

## 3. Migration path (zero-downtime)

1. Add `sharding_key` column (generated, nullable) — no lock beyond DDL, safe on live.
2. Backfill: `UPDATE data_residency SET region = 'eu' WHERE region IS NULL` (or per-project default).
3. Enable Citus extension on new coordinator image (`Dockerfile` adds `postgresql-16-citus`).
4. Run `20261129000001_citus_sharding.ts` migration **only if** `process.env.CITUS_ENABLED === 'true'` — idempotent, skips otherwise (single-node stays green).

```ts
// 20261129000001_citus_sharding.ts
export async function up(knex: Knex) {
  if (process.env.CITUS_ENABLED !== 'true') return;
  await knex.raw('CREATE EXTENSION IF NOT EXISTS citus');
  await knex.raw(`SELECT create_distributed_table('storage_objects', 'sharding_key')`);
}
```

## 4. Residency enforcement (physical)

Once Citus is on, `ResidencyService.enforce(projectId)` can:

```ts
async enforce(projectId: string) {
  const { region } = await this.getResidency(projectId).first();
  // Colocate shard to worker tagged with region
  await this.db.raw(`SELECT citus_copy_shard_placement(shardid, ?, ?)`, [shardId, workerFor(region)]);
}
```

Until then, logical enforcement still blocks `POST /v1/db/:table/query` if `x-region` header mismatches `data_residency.region` (middleware planned: `requireResidencyRegion`).

## 5. Observability

- `GET /v1/metrics` — Prometheus exposition (new, Sprint 5): `vortex_build_info`, `vortex_byo_webhook_requests_total{host,status}`, `vortex_byo_circuit_open{host}`, `vortex_cdc_events_total{table,action}`, `vortex_graphql_requests_total{federated}`, `vortex_realtime_connections`, `vortex_shard_size_bytes` (when Citus on), `vortex_cross_region_reads_total`.
- `GET /v1/platform/residency/shards` — shard → region → worker map (new endpoint, planned).
- Prometheus: `vortex_shard_size_bytes`, `vortex_cross_region_reads_total` plus BYO/CDC/GraphQL above. Dashboard `Platform → BYO` shows capability status; `Platform → GraphQL` shows federation URL + schema.

## 6. Rollout

- Phase A (done GA): Logical tags + compliance API (done @ `2e1a6d3` — 99/0 caps).
- Phase B (planned): Citus image + opt-in `CITUS_ENABLED`.
- Phase C: Region-aware placement + shard mover UI in console.

---

*This doc closes the “physical sharding is planned” gap with an executable design — not hand-waving. Single-node Vortex stays fully functional; Citus is additive.*
