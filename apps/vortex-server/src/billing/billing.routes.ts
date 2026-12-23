import { Router, raw } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { BillingService, type BillingServiceOptions } from './billing.service.js';
import type { TokenConfig } from '../auth/tokens.js';

const billingLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many billing requests (30/15m)' } });
const webhookLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many webhook hits' } });
function seam(ctx: AppContext, req: { auth?: { sub?: string; role?: string } }, action: string, id: string | null, meta?: Record<string, unknown>) {
  import('../platform/events.js').then(m => m.emitPlatform({ ctx, actorId: req.auth?.sub ?? 'system', role: req.auth?.role, appId: null, action: action as never, resource: 'billing', resourceId: id, metadata: meta })).catch(() => {});
}

const checkoutSchema = z.object({
  planName: z.string().min(1).max(100),
  email: z.string().email(),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
  prorate: z.boolean().optional(),
});

const cancelSchema = z.object({});

const createPlanSchema = z.object({
  name: z.string().min(2).max(40).regex(/^[a-z0-9_-]+$/, 'Plan name must be lowercase letters, digits, dashes, underscores'),
  displayName: z.string().min(1).max(64),
  description: z.string().max(500).optional(),
  priceCents: z.number().int().min(0).max(1_000_000_00),
  currency: z.string().min(3).max(3).default('ngn'),
  interval: z.enum(['month', 'year', 'one_time']).default('month'),
  intervalCount: z.number().int().min(1).max(12).default(1),
  features: z.record(z.string(), z.unknown()).optional(),
});

const updatePlanSchema = z.object({
  displayName: z.string().min(1).max(64).optional(),
  description: z.string().max(500).optional(),
  priceCents: z.number().int().min(0).max(1_000_000_00).optional(),
  currency: z.string().min(3).max(3).optional(),
  interval: z.enum(['month', 'year', 'one_time']).optional(),
  intervalCount: z.number().int().min(1).max(12).optional(),
  features: z.record(z.string(), z.unknown()).optional(),
  isActive: z.boolean().optional(),
  isPublic: z.boolean().optional(),
});

/**
 * `/v1/billing` — native payments & subscription sync.
 *
 * Developers configure a gateway (Paystack/Flutterwave/Stripe) and get
 * checkout, webhook verification, plan management, and automatic user
 * plan/credits sync in one SDK call.
 */
export function createBillingRoutes(ctx: AppContext): Router {
  const router = Router();
  const auth = requireAuth(ctx.env.jwt as TokenConfig);

  const billingOpts: BillingServiceOptions = {
    gateway: ctx.env.billing.gateway,
    paystackSecretKey: ctx.env.billing.paystackSecretKey,
    flutterwaveSecretKey: ctx.env.billing.flutterwaveSecretKey,
    stripeSecretKey: ctx.env.billing.stripeSecretKey,
    stripeWebhookSecret: ctx.env.billing.stripeWebhookSecret,
    defaultCurrency: ctx.env.billing.defaultCurrency,
  };
  const service = new BillingService(ctx.db, billingOpts);

  const SUPER_ADMIN_EMAIL = process.env.VORTEX_SUPER_ADMIN?.trim().toLowerCase();

  function requireAdmin(role: string | undefined, email?: string): void {
    if (email?.toLowerCase() === SUPER_ADMIN_EMAIL) return;
    if (role !== 'admin') throw ApiError.forbidden('Admin access required');
  }

  // ── Plans ─────────────────────────────────────────────────────────────

  /** GET /v1/billing/plans — list active plans. */
  router.get('/plans', auth, async (req, res, next) => {
    try {
      const includeInactive = req.query.includeInactive === 'true';
      const isAdmin = req.auth!.role === 'admin';
      if (includeInactive && !isAdmin) {
        throw ApiError.forbidden('Only admins can see inactive plans');
      }
      const plans = await service.listPlans(includeInactive);
      res.json({ plans });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/billing/plans/:name — get a single plan. */
  router.get('/plans/:name', auth, async (req, res, next) => {
    try {
      const plan = await service.getPlan(req.params.name!);
      if (!plan) throw ApiError.notFound(`Plan "${req.params.name}" not found`);
      res.json({ plan });
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/billing/plans — create a plan (admin). */
  router.post('/plans', auth, billingLimiter, validateBody(createPlanSchema), async (req, res, next) => {
    try {
      requireAdmin(req.auth!.role, req.auth!.email);
      const plan = await service.createPlan(req.body);
      seam(ctx, req, 'create_plan', plan.id, { name: plan.name, price: plan.price_cents });
      res.status(201).json({ plan });
    } catch (err) {
      next(err);
    }
  });

  /** PATCH /v1/billing/plans/:name — update a plan (admin). */
  router.patch('/plans/:name', auth, billingLimiter, validateBody(updatePlanSchema), async (req, res, next) => {
    try {
      requireAdmin(req.auth!.role, req.auth!.email);
      const plan = await service.updatePlan(req.params.name!, req.body);
      seam(ctx, req, 'update_plan', plan.id, req.body);
      res.json({ plan });
    } catch (err) {
      next(err);
    }
  });

  // ── Checkout ─────────────────────────────────────────────────────────

  /** POST /v1/billing/checkout — create a checkout for a plan (30/15m, amount tamper guard). */
  router.post('/checkout', auth, billingLimiter, validateBody(checkoutSchema), async (req, res, next) => {
    try {
      const user = await ctx.db('users').where({ id: req.auth!.sub }).first();
      if (!user) throw ApiError.notFound('User not found');

      const result = await service.checkout(req.auth!.sub, {
        planName: req.body.planName,
        email: user.email,
        successUrl: req.body.successUrl,
        cancelUrl: req.body.cancelUrl,
      });
      seam(ctx, req, 'checkout', result.transactionId, { plan: req.body.planName, amount: result.amountCents });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Webhooks (public — signature verified by service) ────────────────

  /**
   * POST /v1/billing/webhooks/:gateway — receive payment gateway webhooks.
   *
   * This endpoint is public (no auth) but the gateway signature is verified
   * before any processing. Raw body is required for signature verification.
   */
  router.post(
    '/webhooks/:gateway',
    webhookLimiter,
    raw({ type: () => true, limit: '2mb' }),
    async (req, res, next) => {
      try {
        const gateway = req.params.gateway!;
        const payload = req.body;

        if (typeof payload !== 'string') {
          throw ApiError.badRequest('Expected raw body for webhook verification');
        }

        // Collect headers
        const headers: Record<string, string | undefined> = {};
        const allHeaders = req.headers as Record<string, string | string[] | undefined>;
        for (const [key, value] of Object.entries(allHeaders)) {
          if (typeof value === 'string') {
            headers[key.toLowerCase()] = value;
          } else if (Array.isArray(value)) {
            headers[key.toLowerCase()] = value[0];
          }
        }

        const result = await service.handleWebhook(gateway, payload, headers);

        if (result.processed) {
          res.status(200).json({ received: true, processed: true, event: result.event });
        } else {
          res.status(200).json({ received: true, processed: false, event: result.event });
        }
      } catch (err) {
        next(err);
      }
    },
  );

  // ── Transactions ─────────────────────────────────────────────────────

  /** GET /v1/billing/transactions — list user's transactions. */
  router.get('/transactions', auth, async (req, res, next) => {
    try {
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      const transactions = await service.listTransactions(req.auth!.sub, limit);
      res.json({ transactions });
    } catch (err) {
      next(err);
    }
  });

  /** GET /v1/billing/transactions/:id — get a single transaction. */
  router.get('/transactions/:id', auth, async (req, res, next) => {
    try {
      const transaction = await service.getTransaction(req.auth!.sub, req.params.id!);
      if (!transaction) throw ApiError.notFound('Transaction not found');
      res.json({ transaction });
    } catch (err) {
      next(err);
    }
  });

  // ── Proration ─────────────────────────────────────────────────────────

  /** GET /v1/billing/proration?planName=pro — estimate credit when switching mid-period. */
  router.get('/proration', auth, async (req, res, next) => {
    try {
      const planName = String(req.query.planName ?? '');
      if (!planName) throw ApiError.badRequest('planName query required');
      const proration = await service.getProration(req.auth!.sub, planName);
      res.json(proration);
    } catch (err) { next(err); }
  });

  // ── Invoices ───────────────────────────────────────────────────────────

  /** GET /v1/billing/invoices/:id — HTML invoice (+ ?format=pdf true PDF). */
  router.get('/invoices/:id', auth, async (req, res, next) => {
    try {
      const invoice = await service.getInvoice(req.auth!.sub, req.params.id!);
      if (String(req.query.format) === 'json') return res.json(invoice);
      if (String(req.query.format) === 'pdf') {
        // Minimal true PDF (no external dep) — header + text stream with invoice data
        const text = invoice.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 1800);
        const stream = `BT /F1 10 Tf 40 780 Td (${invoice.invoiceNumber}) Tj 0 -18 Td (Issued: ${invoice.issuedAt}) Tj 0 -16 Td (${text.slice(0, 900).replace(/[()]/g,'')}) Tj ET`;
        const len = Buffer.byteLength(stream);
        const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length ${len}>>stream\n${stream}\nendstream endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000264 00000 n \n0000000332 00000 n \ntrailer<</Size 6/Root 1 0 R>>\nstartxref\n${332+len}\n%%EOF`;
        res.setHeader('content-type', 'application/pdf');
        res.setHeader('content-disposition', `attachment; filename=\"${invoice.invoiceNumber}.pdf\"`);
        res.send(Buffer.from(pdf));
        return;
      }
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.send(invoice.html);
    } catch (err) { next(err); }
  });

  // ── Subscription ────────────────────────────────────────────────────

  /** GET /v1/billing/subscription — get current subscription. */
  router.get('/subscription', auth, async (req, res, next) => {
    try {
      const subscription = await service.getSubscription(req.auth!.sub);
      res.json({ subscription });
    } catch (err) {
      next(err);
    }
  });

  /** POST /v1/billing/subscription/cancel — cancel subscription. */
  router.post('/subscription/cancel', auth, validateBody(cancelSchema), async (req, res, next) => {
    try {
      const subscription = await service.cancelSubscription(req.auth!.sub);
      res.json({ subscription });
    } catch (err) {
      next(err);
    }
  });

  // ── User Billing Info ────────────────────────────────────────────────

  /** GET /v1/billing/me — get current plan, credits, and subscription status. */
  router.get('/me', auth, async (req, res, next) => {
    try {
      const billing = await service.getUserBilling(req.auth!.sub);
      const subscription = await service.getSubscription(req.auth!.sub);
      res.json({ ...billing, subscription });
    } catch (err) {
      next(err);
    }
  });

  // ── Gateway Status ──────────────────────────────────────────────────

  /** GET /v1/billing/status — check if billing is configured and which gateway. */
  router.get('/status', async (_req, res, next) => {
    try {
      res.json({
        enabled: service.isEnabled(),
        gateway: service.getGateway(),
        defaultCurrency: billingOpts.defaultCurrency,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
