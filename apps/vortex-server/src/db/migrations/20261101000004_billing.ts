import type { Knex } from 'knex';

/**
 * Migration: billing & payments infrastructure.
 *
 * Adds the tables and columns needed for the native Auth + Payments +
 * Webhook Sync module. Supports multiple gateways (Paystack, Flutterwave,
 * Stripe) with a unified transaction/subscription model.
 */
export async function up(knex: Knex): Promise<void> {

  // ── Billing Plans ─────────────────────────────────────────────────────
  // Catalog of purchasable plans (free, pro, business, etc.).
  await knex.schema.createTable('billing_plans', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable().unique(); // e.g. "pro", "business" (unique for ON CONFLICT seed)
    t.text('display_name').notNullable();  // e.g. "Pro Plan"
    t.text('description').nullable();
    t.integer('price_cents').notNullable().defaultTo(0); // price in cents
    t.text('currency').notNullable().defaultTo('ngn');   // ngn, usd, etc.
    t.text('interval').notNullable().defaultTo('month'); // month, year, one_time
    t.integer('interval_count').notNullable().defaultTo(1);
    t.jsonb('features').nullable(); // { apiCalls: 100000, storageMb: 5120, ... }
    t.boolean('is_active').notNullable().defaultTo(true);
    t.boolean('is_public').notNullable().defaultTo(true);
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['is_active']);
    t.index(['is_public']);
  });

  // ── Billing Transactions ──────────────────────────────────────────────
  // Every payment attempt — successful, failed, refunded. Immutable record.
  await knex.schema.createTable('billing_transactions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('gateway').notNullable();       // paystack, flutterwave, stripe
    t.text('gateway_transaction_id').nullable(); // ID from the gateway
    t.text('plan_id').nullable();
    t.integer('amount_cents').notNullable();
    t.text('currency').notNullable();
    t.text('status').notNullable().defaultTo('pending'); // pending, success, failed, refunded, cancelled
    t.text('reference').notNullable();     // unique reference string
    t.text('failure_reason').nullable();
    t.jsonb('metadata').nullable();        // { planName, appId, ... }
    t.timestamp('completed_at', { useTz: true }).nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.index(['user_id']);
    t.index(['gateway']);
    t.index(['status']);
    t.index(['reference']);
    t.index(['gateway_transaction_id']);
  });

  // ── Billing Subscriptions ─────────────────────────────────────────────
  // Active/cancelled subscriptions linking a user to a plan.
  await knex.schema.createTable('billing_subscriptions', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('user_id').notNullable();
    t.text('plan_id').notNullable();
    t.text('gateway').notNullable();
    t.text('gateway_subscription_id').nullable();
    t.text('status').notNullable().defaultTo('active'); // active, cancelled, expired, paused
    t.timestamp('current_period_start', { useTz: true }).nullable();
    t.timestamp('current_period_end', { useTz: true }).nullable();
    t.text('cancel_at_period_end').nullable();
    t.text('last_renewal_transaction_id').nullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('cancelled_at', { useTz: true }).nullable();
    t.index(['user_id']);
    t.index(['plan_id']);
    t.index(['status']);
    t.index(['gateway_subscription_id']);
  });

  // ── Add billing columns to users ──────────────────────────────────────
  await knex.schema.alterTable('users', (t) => {
    t.text('plan').nullable();                            // current plan name
    t.integer('credits').nullable().defaultTo(0);        // remaining credits
    t.timestamp('plan_expires_at', { useTz: true }).nullable();
    t.text('active_subscription_id').nullable();         // FK to billing_subscriptions
  });

  // ── Seed default plans ────────────────────────────────────────────────
  // Gemini margin-fix: annual = 12 × monthly (0% discount). Infrastructure runs every month —
  // giving 2 free months for yearly would absorb server overhead. Annual is billed as one
  // upfront invoice for convenience + zero-cost perks (badge, log retention, priority queue)
  // — not a price cut. 5 tiers match the marketing grid: Free / Starter $9 / Pro $29 /
  // Business $79 / Enterprise $199. Yearly = 12× paid upfront.
  const defaultPlans = [
    {
      name: 'free', display_name: 'Free', description: 'For individuals and side projects — 1 project, 1GB DB, 1GB storage, 10K realtime/day',
      price_cents: 0, currency: 'usd', interval: 'month', interval_count: 1,
      features: { apiCalls: 10000, storageMb: 1024, functions: 5, projects: 1, realtimePerDay: 10000, annualPerks: [] },
      is_active: true, is_public: true,
    },
    {
      name: 'starter', display_name: 'Starter', description: 'For developers — 3 projects, 5GB DB, 10GB storage, 100K realtime/day',
      price_cents: 900, currency: 'usd', interval: 'month', interval_count: 1,
      features: { apiCalls: 100000, storageMb: 5120, functions: 15, projects: 3, realtimePerDay: 100000, annualPerks: ['Billed yearly — one invoice', 'Early access to new features'] },
      is_active: true, is_public: true,
    },
    {
      name: 'starter_yearly', display_name: 'Starter (Yearly)', description: 'Starter billed annually — same rate, one invoice',
      price_cents: 10800, currency: 'usd', interval: 'year', interval_count: 1,
      features: { apiCalls: 100000, storageMb: 5120, functions: 15, projects: 3, realtimePerDay: 100000, annualPerks: ['Billed yearly — one invoice', 'Early access to new features'], billedAs: '12 × $9' },
      is_active: true, is_public: true,
    },
    {
      name: 'pro', display_name: 'Pro', description: 'For production apps — 10 projects, 25GB DB, 50GB storage, 500K realtime/day',
      price_cents: 2900, currency: 'usd', interval: 'month', interval_count: 1,
      features: { apiCalls: 500000, storageMb: 25600, functions: 50, projects: 10, realtimePerDay: 500000, annualPerks: ['Billed yearly — one invoice', 'Priority feature requests', 'Custom domain badge'] },
      is_active: true, is_public: true,
    },
    {
      name: 'pro_yearly', display_name: 'Pro (Yearly)', description: 'Pro billed annually — same rate, one invoice',
      price_cents: 34800, currency: 'usd', interval: 'year', interval_count: 1,
      features: { apiCalls: 500000, storageMb: 25600, functions: 50, projects: 10, realtimePerDay: 500000, annualPerks: ['Billed yearly — one invoice', 'Priority feature requests', 'Custom domain badge'], billedAs: '12 × $29' },
      is_active: true, is_public: true,
    },
    {
      name: 'business', display_name: 'Business', description: 'For growing apps — 25 projects, 100GB DB, 200GB storage, 2M realtime/day',
      price_cents: 7900, currency: 'usd', interval: 'month', interval_count: 1,
      features: { apiCalls: 5000000, storageMb: 102400, functions: 200, projects: 25, realtimePerDay: 2000000, annualPerks: ['Billed yearly — one invoice', 'Extended 90-day log retention', 'Quarterly health check'] },
      is_active: true, is_public: true,
    },
    {
      name: 'business_yearly', display_name: 'Business (Yearly)', description: 'Business billed annually — same rate, one invoice',
      price_cents: 94800, currency: 'usd', interval: 'year', interval_count: 1,
      features: { apiCalls: 5000000, storageMb: 102400, functions: 200, projects: 25, realtimePerDay: 2000000, annualPerks: ['Billed yearly — one invoice', 'Extended 90-day log retention', 'Quarterly health check'], billedAs: '12 × $79' },
      is_active: true, is_public: true,
    },
    {
      name: 'enterprise', display_name: 'Enterprise', description: 'For high-traffic — unlimited projects, 500GB DB, 1TB storage, 10M realtime/day',
      price_cents: 19900, currency: 'usd', interval: 'month', interval_count: 1,
      features: { apiCalls: 10000000, storageMb: 512000, functions: 500, projects: 999, realtimePerDay: 10000000, annualPerks: ['Billed yearly — one invoice', 'Dedicated onboarding', 'Annual architecture review'] },
      is_active: true, is_public: true,
    },
    {
      name: 'enterprise_yearly', display_name: 'Enterprise (Yearly)', description: 'Enterprise billed annually — same rate, one invoice',
      price_cents: 238800, currency: 'usd', interval: 'year', interval_count: 1,
      features: { apiCalls: 10000000, storageMb: 512000, functions: 500, projects: 999, realtimePerDay: 10000000, annualPerks: ['Billed yearly — one invoice', 'Dedicated onboarding', 'Annual architecture review'], billedAs: '12 × $199' },
      is_active: true, is_public: true,
    },
  ];

  for (const plan of defaultPlans) {
    await knex('billing_plans').insert(plan).onConflict(['name']).ignore();
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('active_subscription_id');
    t.dropColumn('plan_expires_at');
    t.dropColumn('credits');
    t.dropColumn('plan');
  });
  await knex.schema.dropTable('billing_subscriptions');
  await knex.schema.dropTable('billing_transactions');
  await knex.schema.dropTable('billing_plans');
}
