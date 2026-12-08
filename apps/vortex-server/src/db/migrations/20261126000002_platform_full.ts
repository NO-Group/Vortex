import type { Knex } from 'knex';

/**
 * Migration: Full platform capability layer.
 *
 * Adds all missing capability areas from the comprehensive backend
 * checklist, integrated as a synchronized layered system:
 *
 * Auth: Phone/OTP, Passkeys, Organizations
 * Authz: ABAC, fine-grained permissions, anomaly detection
 * Database: Document store, stored procedures, backups
 * Storage: Lifecycle policies, media transcoding
 * Functions: Job queues with retries/DLQ
 * API: GraphQL, RPC, idempotency, versioning
 * Search: Fuzzy, semantic, geospatial, ranking
 * Notifications: SMS, preferences, queues, scheduled
 * AI: Moderation, tagging, recommendations
 * Streaming: WebRTC signaling, HLS
 * Analytics: Usage metrics, user activity
 * Platform: Resource quotas, data export, residency, CDN, distributed cache
 */
export async function up(knex: Knex): Promise<void> {
  // ── Phone / OTP Auth ─────────────────────────────────────────────────
  await knex.schema.createTable('phone_auth', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').nullable();
    t.text('phone').notNullable(); // E.164 format
    t.text('otp_hash').notNullable(); // hash of the OTP
    t.text('provider').notNullable().defaultTo('sms'); // sms | voice
    t.text('status').notNullable().defaultTo('pending'); // pending | verified | expired
    t.timestamp('expires_at', { useTz: true }).notNullable();
    t.timestamp('verified_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
    t.index(['phone']);
    t.index(['status']);
  });

  // ── Passkeys (WebAuthn) ─────────────────────────────────────────────
  await knex.schema.createTable('passkeys', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('credential_id').notNullable(); // base64url credential ID
    t.text('public_key').notNullable(); // COSE public key
    t.text('sign_count').notNullable().defaultTo('0');
    t.text('transports').nullable(); // ["usb", "nfc", ...]
    t.text('device_name').nullable();
    t.boolean('backup_eligible').notNullable().defaultTo(false);
    t.boolean('backup_state').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('last_used_at', { useTz: true }).nullable();
    t.index(['user_id']);
    t.index(['credential_id']);
  });

  // ── Organizations & Team Accounts ──────────────────────────────────
  await knex.schema.createTable('organizations', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.text('slug').notNullable().unique();
    t.text('owner_id').notNullable();
    t.jsonb('metadata').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('org_members', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('org_id').notNullable();
    t.text('user_id').notNullable();
    t.text('role').notNullable().defaultTo('member'); // owner | admin | member | viewer
    t.text('status').notNullable().defaultTo('active'); // active | pending | removed
    t.timestamp('joined_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['org_id']);
    t.index(['user_id']);
    t.index(['role']);
  });

  // ── ABAC (Attribute-Based Access Control) ───────────────────────────
  await knex.schema.createTable('abac_policies', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.text('table_name').notNullable();
    t.text('action').notNullable(); // select | insert | update | delete
    t.jsonb('attributes').notNullable(); // { subject: {...}, resource: {...}, action: {...}, environment: {...} }
    t.jsonb('condition').notNullable(); // boolean expression tree
    t.text('effect').notNullable().defaultTo('allow'); // allow | deny
    t.integer('priority').notNullable().defaultTo(0);
    t.boolean('enabled').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['table_name']);
    t.index(['action']);
    t.index(['enabled']);
  });

  // ── Fine-grained permissions ───────────────────────────────────────
  await knex.schema.createTable('fine_grained_permissions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('subject_type').notNullable(); // user | role | org | api_key
    t.text('subject_id').notNullable();
    t.text('resource_type').notNullable(); // table | column | function | route
    t.text('resource_id').notNullable();
    t.text('action').notNullable(); // read | write | delete | execute
    t.text('effect').notNullable().defaultTo('allow'); // allow | deny
    t.boolean('enabled').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['subject_type', 'subject_id']);
    t.index(['resource_type', 'resource_id']);
    t.index(['action']);
  });

  // ── Anomaly / Suspicious Activity Detection ─────────────────────────
  await knex.schema.createTable('anomaly_events', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').nullable();
    t.text('ip_address').nullable();
    t.text('type').notNullable(); // login_burst | api_abuse | query_anomaly | storage_abuse
    t.integer('severity').notNullable().defaultTo(1); // 1-5
    t.jsonb('metadata').nullable();
    t.text('status').notNullable().defaultTo('open'); // open | resolved | dismissed
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
    t.index(['type']);
    t.index(['status']);
    t.index(['severity']);
  });

  // ── Document Database Store ─────────────────────────────────────────
  await knex.schema.createTable('document_collections', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable().unique();
    t.text('owner_id').nullable();
    t.text('org_id').nullable();
    t.text('schema').nullable(); // JSON schema for validation
    t.boolean('indexed').notNullable().defaultTo(false);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('documents', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('collection_id').notNullable();
    t.text('owner_id').nullable();
    t.jsonb('data').notNullable(); // the document body
    t.text('index_key').nullable(); // extracted index key for fast lookup
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['collection_id']);
    t.index(['owner_id']);
    t.index(['index_key']);
  });

  // ── Stored Procedures ───────────────────────────────────────────────
  await knex.schema.createTable('stored_procedures', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable().unique();
    t.text('language').notNullable().defaultTo('sql'); // sql | plpgsql | js
    t.text('body').notNullable();
    t.jsonb('parameters').nullable(); // [{ name, type, mode }]
    t.jsonb('returns').nullable();
    t.text('owner_id').nullable();
    t.boolean('enabled').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  // ── Backups ─────────────────────────────────────────────────────────
  await knex.schema.createTable('backups', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.text('type').notNullable().defaultTo('full'); // full | incremental | logical
    t.text('status').notNullable().defaultTo('pending'); // pending | running | completed | failed
    t.text('storage_path').nullable();
    t.text('size_bytes').nullable();
    t.text('triggered_by').nullable();
    t.text('trigger_type').notNullable().defaultTo('manual'); // manual | scheduled | on_demand
    t.timestamp('started_at', { useTz: true }).nullable();
    t.timestamp('completed_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['status']);
    t.index(['type']);
  });

  // ── Job Queues ──────────────────────────────────────────────────────
  await knex.schema.createTable('job_queue', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('queue_name').notNullable().defaultTo('default');
    t.text('job_type').notNullable();
    t.jsonb('payload').notNullable();
    t.text('status').notNullable().defaultTo('queued'); // queued | running | completed | failed | delayed
    t.integer('priority').notNullable().defaultTo(0);
    t.integer('attempts').notNullable().defaultTo(0);
    t.integer('max_attempts').notNullable().defaultTo(3);
    t.timestamp('run_after', { useTz: true }).nullable(); // scheduled time
    t.text('locked_by').nullable();
    t.timestamp('locked_at', { useTz: true }).nullable();
    t.text('error').nullable();
    t.timestamp('completed_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['queue_name', 'status']);
    t.index(['status', 'priority']);
    t.index(['run_after']);
  });

  await knex.schema.createTable('dead_letter_queue', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('queue_name').notNullable();
    t.text('job_type').notNullable();
    t.jsonb('payload').notNullable();
    t.text('error').notNullable();
    t.integer('attempts').notNullable();
    t.text('original_id').nullable();
    t.timestamp('failed_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['queue_name']);
  });

  // ── Idempotency ──────────────────────────────────────────────────────
  await knex.schema.createTable('idempotency_keys', (t) => {
    t.text('idempotency_key').primary();
    t.text('api_key_id').nullable();
    t.text('method').notNullable();
    t.text('path').notNullable();
    t.text('request_hash').notNullable();
    t.jsonb('response').nullable();
    t.integer('status_code').nullable();
    t.text('status').notNullable().defaultTo('completed');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('expires_at', { useTz: true }).nullable();
    t.index(['api_key_id']);
    t.index(['expires_at']);
  });

  // ── API Versioning ───────────────────────────────────────────────────
  await knex.schema.createTable('api_versions', (t) => {
    t.text('version').primary();
    t.text('status').notNullable().defaultTo('active'); // active | deprecated | sunset
    t.timestamp('released_at', { useTz: true }).nullable();
    t.timestamp('sunset_at', { useTz: true }).nullable();
    t.jsonb('changes').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  // ── Search: Ranking & Trending ──────────────────────────────────────
  // Must match SearchRankingService: index_name, field_name, weight, boost
  await knex.schema.createTable('search_rankings', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('index_name').notNullable();
    t.text('field_name').notNullable();
    t.double('weight').notNullable();
    t.double('boost').notNullable().defaultTo(1);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['index_name', 'field_name']);
    t.index(['index_name']);
  });

  await knex.schema.createTable('trending_content', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('index_name').notNullable();
    t.text('content_id').notNullable();
    t.text('query').notNullable();
    t.integer('score').notNullable().defaultTo(1);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['index_name', 'content_id']);
    t.index(['index_name']);
  });

  // ── Notification Preferences & Queues ───────────────────────────────
  // Must match NotificationsExtService: user_id, channel, event_type
  await knex.schema.createTable('notification_preferences', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('channel').notNullable();
    t.text('event_type').notNullable();
    t.boolean('enabled').notNullable().defaultTo(true);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['user_id', 'channel', 'event_type']);
    t.index(['user_id']);
  });

  await knex.schema.createTable('notification_queue', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('event_type').notNullable();
    t.text('channel').notNullable().defaultTo('in_app');
    t.jsonb('payload').notNullable();
    t.integer('priority').notNullable().defaultTo(5);
    t.text('status').notNullable().defaultTo('queued');
    t.integer('attempts').notNullable().defaultTo(0);
    t.timestamp('delivered_at', { useTz: true }).nullable();
    t.text('last_error').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
    t.index(['status']);
    t.index(['channel']);
  });

  // ── AI: Moderation, Tagging, Recommendations ────────────────────────
  // Must match AIService
  await knex.schema.createTable('moderation_queue', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('content_type').notNullable();
    t.text('content_id').notNullable();
    t.text('content').notNullable();
    t.text('submitted_by').nullable();
    t.text('status').notNullable().defaultTo('pending');
    t.text('verdict').nullable();
    t.text('review_reason').nullable();
    t.timestamp('reviewed_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['content_type']);
    t.index(['status']);
  });

  await knex.schema.createTable('auto_tags', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('content_type').notNullable();
    t.text('content_id').notNullable();
    t.text('tag').notNullable();
    t.text('source').notNullable().defaultTo('ai');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['content_type', 'content_id', 'tag']);
    t.index(['content_type', 'content_id']);
    t.index(['tag']);
  });

  await knex.schema.createTable('recommendations', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('content_type').notNullable();
    t.text('content_id').notNullable();
    t.text('interaction').notNullable();
    t.double('score').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'content_type']);
    t.index(['score']);
  });

  // ── Streaming ────────────────────────────────────────────────────────
  // Must match StreamService: type, room, owner_id, participants, status, metadata
  await knex.schema.createTable('stream_sessions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('type').notNullable(); // webrtc | rtmp | hls
    t.text('room').nullable();
    t.text('owner_id').notNullable();
    t.jsonb('participants').notNullable().defaultTo('[]');
    t.text('status').notNullable().defaultTo('active');
    t.jsonb('metadata').nullable();
    t.timestamp('last_activity_at', { useTz: true }).nullable();
    t.timestamp('ended_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['type']);
    t.index(['room']);
    t.index(['status']);
  });

  // ── Analytics ────────────────────────────────────────────────────────
  // Must match AnalyticsService: event_type, event_name, user_id, metadata + api_usage_metrics
  await knex.schema.createTable('analytics_events', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('event_type').notNullable();
    t.text('event_name').notNullable();
    t.text('user_id').nullable();
    t.jsonb('metadata').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['event_type']);
    t.index(['event_name']);
    t.index(['user_id']);
    t.index(['created_at']);
  });

  await knex.schema.createTable('api_usage_metrics', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('api_key_id').nullable();
    t.text('method').notNullable();
    t.text('endpoint').notNullable();
    t.integer('status_code').notNullable();
    t.integer('duration_ms').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['api_key_id']);
    t.index(['endpoint']);
    t.index(['created_at']);
  });

  // ── Resource Quotas ──────────────────────────────────────────────────
  // Must match QuotasService: project_id, resource, limit, period, used
  await knex.schema.createTable('resource_quotas', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('project_id').notNullable();
    t.text('resource').notNullable();
    t.integer('limit').notNullable();
    t.text('period').notNullable().defaultTo('month');
    t.integer('used').notNullable().defaultTo(0);
    t.timestamp('last_reset_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['project_id', 'resource', 'period']);
    t.index(['project_id']);
    t.index(['resource']);
  });

  // ── Data Export ─────────────────────────────────────────────────────
  // Must match DataExportService: name, format, tables, project_id, status, file_size_bytes, error
  await knex.schema.createTable('data_exports', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.text('format').notNullable(); // json | csv | sql | parquet
    t.jsonb('tables').nullable();
    t.text('project_id').nullable();
    t.text('status').notNullable().defaultTo('pending');
    t.integer('file_size_bytes').nullable();
    t.text('error').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('completed_at', { useTz: true }).nullable();
    t.index(['project_id']);
    t.index(['status']);
  });

  // ── Data Residency ───────────────────────────────────────────────────
  // Must match ResidencyService: project_id, region, compliance, enforced
  await knex.schema.createTable('data_residency', (t) => {
    t.text('project_id').primary();
    t.text('region').notNullable();
    t.jsonb('compliance').nullable();
    t.boolean('enforced').notNullable().defaultTo(true);
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['region']);
  });

  // ── Storage Lifecycle Policies ──────────────────────────────────────
  // Must match LifecycleService: resource, action, conditions, enabled
  await knex.schema.createTable('lifecycle_policies', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('resource').notNullable();
    t.text('action').notNullable(); // retain | archive | delete | tier
    t.jsonb('conditions').nullable();
    t.boolean('enabled').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['resource']);
    t.index(['enabled']);
  });

  // ── Media Transcoding Jobs ───────────────────────────────────────────
  // Must match MediaService: media_type, operation, source_url, options, owner_id, status, result, error
  await knex.schema.createTable('media_jobs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('media_type').notNullable();
    t.text('operation').notNullable();
    t.text('source_url').notNullable();
    t.jsonb('options').nullable();
    t.text('owner_id').nullable();
    t.text('status').notNullable().defaultTo('queued');
    t.jsonb('result').nullable();
    t.text('error').nullable();
    t.timestamp('started_at', { useTz: true }).nullable();
    t.timestamp('completed_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['status']);
    t.index(['operation']);
    t.index(['owner_id']);
  });

  // ── Distributed Cache ────────────────────────────────────────────────
  // Must match DistCacheService: cache_key, namespace, value, expires_at, hits
  await knex.schema.createTable('distributed_cache', (t) => {
    t.text('cache_key').primary();
    t.text('namespace').nullable();
    t.text('value').nullable(); // JSON stringified
    t.timestamp('expires_at', { useTz: true }).nullable();
    t.integer('hits').notNullable().defaultTo(0);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['namespace']);
    t.index(['expires_at']);
  });

  // ── CDN Integration ──────────────────────────────────────────────────
  // Must match CDNService: name, provider, origin, cache_ttl_seconds, enabled, config
  await knex.schema.createTable('cdn_configs', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.text('provider').notNullable().defaultTo('cloudflare');
    t.text('origin').notNullable();
    t.integer('cache_ttl_seconds').notNullable().defaultTo(3600);
    t.boolean('enabled').notNullable().defaultTo(true);
    t.jsonb('config').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['provider']);
    t.index(['enabled']);
  });

  // ── Typing Indicators & Presence (extends realtime) ──────────────────
  // Must match TypingService: user_id, room, is_typing, expires_at
  await knex.schema.createTable('typing_indicators', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('room').notNullable();
    t.text('user_id').notNullable();
    t.boolean('is_typing').notNullable().defaultTo(false);
    t.timestamp('expires_at', { useTz: true }).nullable();
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.unique(['user_id', 'room']);
    t.index(['room']);
  });

  // ── Platform Capability Registry ─────────────────────────────────────
  // The unified layer that tracks every capability and its status.
  await knex.schema.createTable('platform_capabilities', (t) => {
    t.text('id').primary(); // e.g. "database.relational"
    t.text('category').notNullable(); // database | auth | authz | storage | realtime | etc.
    t.text('name').notNullable();
    t.text('status').notNullable().defaultTo('available'); // available | beta | planned | experimental
    t.text('version').nullable();
    t.jsonb('metadata').nullable();
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['category']);
    t.index(['status']);
  });

  // ── Distributed Tracing ──────────────────────────────────────────────
  // Must match TracingService: trace_id, span_id, parent_span_id, service, operation, start_time, end_time, duration_ms, status, attributes
  await knex.schema.createTable('traces', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('trace_id').notNullable();
    t.text('span_id').notNullable().unique();
    t.text('parent_span_id').nullable();
    t.text('service').notNullable();
    t.text('operation').notNullable();
    t.timestamp('start_time', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('end_time', { useTz: true }).nullable();
    t.integer('duration_ms').nullable();
    t.text('status').notNullable().defaultTo('ok'); // ok | error
    t.jsonb('attributes').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['trace_id']);
    t.index(['service']);
    t.index(['operation']);
  });
}

export async function down(knex: Knex): Promise<void> {
  const tables = [
    'traces', 'platform_capabilities', 'typing_indicators', 'cdn_configs',
    'distributed_cache', 'media_jobs', 'lifecycle_policies', 'data_residency',
    'data_exports', 'resource_quotas', 'api_usage_metrics', 'analytics_events',
    'stream_sessions', 'recommendations', 'auto_tags', 'moderation_queue',
    'notification_queue', 'notification_preferences', 'trending_content',
    'search_rankings', 'api_versions', 'idempotency_keys', 'dead_letter_queue',
    'job_queue', 'backups', 'stored_procedures', 'documents', 'document_collections',
    'anomaly_events', 'fine_grained_permissions', 'abac_policies', 'org_members',
    'organizations', 'passkeys', 'phone_auth',
  ];
  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}
