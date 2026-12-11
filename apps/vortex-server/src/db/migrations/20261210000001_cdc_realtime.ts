import type { Knex } from 'knex';

/**
 * CDC Realtime — Postgres trigger → pg_notify → LISTEN fan-out.
 *
 * Supabase parity: Supabase tails WAL/pgoutput so any DB write (even raw
 * psql) reaches realtime. Vortex before this was app-layer only
 * (query.service → bus.emitTableChange). This migration adds the DB-side
 * half:
 *
 *   - vortex_cdc_notify()          trigger function → pg_notify('vortex_cdc', json)
 *   - vortex_enable_cdc(text)      idempotent installer for any table
 *   - vortex_disable_cdc(text)     removal helper
 *   - vortex_cdc_tables            registry (observable, mirrors Supabase publication)
 *
 * Triggers are opt-in per table (CDC_ENABLED env gates the listener).
 * Free-tier stays app-layer only; production flips CDC_ENABLED=true.
 */
export async function up(knex: Knex): Promise<void> {
  // Notify function — payload matches TableChange shape (table/action/rows/actorId/timestamp)
  // 8000B pg_notify limit is respected by sending one row per event (jsonb_build_array).
  // Actor is propagated via SET LOCAL vortex.actor_id (same transaction as DML).
  await knex.raw(`
    CREATE OR REPLACE FUNCTION vortex_cdc_notify() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    DECLARE
      payload jsonb;
      actor text;
    BEGIN
      actor := current_setting('vortex.actor_id', true);
      -- NULL actor means direct DB write / background job — still fan-out, actorId stays null
      IF TG_OP = 'INSERT' THEN
        payload := jsonb_build_object(
          'table', TG_TABLE_NAME,
          'action', 'INSERT',
          'rows', jsonb_build_array(row_to_json(NEW)),
          'actorId', actor,
          'timestamp', (now() AT TIME ZONE 'utc')::text
        );
      ELSIF TG_OP = 'UPDATE' THEN
        payload := jsonb_build_object(
          'table', TG_TABLE_NAME,
          'action', 'UPDATE',
          'rows', jsonb_build_array(row_to_json(NEW)),
          'actorId', actor,
          'timestamp', (now() AT TIME ZONE 'utc')::text
        );
      ELSE
        payload := jsonb_build_object(
          'table', TG_TABLE_NAME,
          'action', 'DELETE',
          'rows', jsonb_build_array(row_to_json(OLD)),
          'actorId', actor,
          'timestamp', (now() AT TIME ZONE 'utc')::text
        );
      END IF;

      PERFORM pg_notify('vortex_cdc', payload::text);
      RETURN COALESCE(NEW, OLD);
    END;
    $$;
  `);

  // Installer — idempotent, safe to call repeatedly
  await knex.raw(`
    CREATE OR REPLACE FUNCTION vortex_enable_cdc(target_table text) RETURNS void
    LANGUAGE plpgsql
    AS $$
    DECLARE
      q text;
    BEGIN
      IF target_table IS NULL OR target_table = '' THEN
        RAISE EXCEPTION 'vortex_enable_cdc: target_table must be non-empty';
      END IF;
      -- validate identifier to prevent injection (mirrors assertIdentifier)
      IF target_table !~ '^[a-zA-Z_][a-zA-Z0-9_]*$' THEN
        RAISE EXCEPTION 'vortex_enable_cdc: invalid table name %', target_table;
      END IF;
      q := format('DROP TRIGGER IF EXISTS vortex_cdc_trigger ON %I', target_table);
      EXECUTE q;
      q := format(
        'CREATE TRIGGER vortex_cdc_trigger AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION vortex_cdc_notify()',
        target_table
      );
      EXECUTE q;
    END;
    $$;
  `);

  await knex.raw(`
    CREATE OR REPLACE FUNCTION vortex_disable_cdc(target_table text) RETURNS void
    LANGUAGE plpgsql
    AS $$
    DECLARE
      q text;
    BEGIN
      IF target_table IS NULL OR target_table = '' THEN
        RAISE EXCEPTION 'vortex_disable_cdc: target_table must be non-empty';
      END IF;
      IF target_table !~ '^[a-zA-Z_][a-zA-Z0-9_]*$' THEN
        RAISE EXCEPTION 'vortex_disable_cdc: invalid table name %', target_table;
      END IF;
      q := format('DROP TRIGGER IF EXISTS vortex_cdc_trigger ON %I', target_table);
      EXECUTE q;
    END;
    $$;
  `);

  // Registry — observable parity with Supabase's publication/subscription tables
  const hasRegistry = await knex.schema.hasTable('vortex_cdc_tables');
  if (!hasRegistry) {
    await knex.schema.createTable('vortex_cdc_tables', (t) => {
      t.text('table_name').primary();
      t.boolean('enabled').notNullable().defaultTo(true);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(knex.fn.now());
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  // Remove triggers for registered tables, then drop helpers
  const rows: { table_name: string }[] = await knex('vortex_cdc_tables').select('table_name').catch(() => []);
  for (const r of rows) {
    await knex.raw('SELECT vortex_disable_cdc(?)', [r.table_name]).catch(() => {});
  }
  await knex.raw('DROP FUNCTION IF EXISTS vortex_disable_cdc(text)').catch(() => {});
  await knex.raw('DROP FUNCTION IF EXISTS vortex_enable_cdc(text)').catch(() => {});
  await knex.raw('DROP FUNCTION IF EXISTS vortex_cdc_notify() CASCADE').catch(() => {});
  await knex.schema.dropTableIfExists('vortex_cdc_tables');
}
