import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { Chip, GlassButton, GradientButton, PageTitle, GlassCard } from '../components/Glass.js';
import { formatDateTime } from '../lib/format.js';

// ── Types ─────────────────────────────────────────────────────────────
type Category =
  | 'boilerplate'
  | 'starter'
  | 'plugin'
  | 'integration'
  | 'function'
  | 'schema'
  | 'ui-kit'
  | 'workflow';

type PricingKind = 'free' | 'paid' | 'freemium';

interface MarketplaceItem {
  id: string;
  slug: string;
  title: string;
  shortDesc: string;
  longDesc: string;
  category: Category;
  pricing: PricingKind;
  priceCents: number | null; // null for free, number for paid/freemium upsell
  tags: string[];
  stack: string[];
  includes: string[];
  publisher: { name: string; handle: string; verified: boolean; avatar: string };
  stats: { installs: number; stars: number; rating: number; reviews: number };
  featured: boolean;
  official: boolean;
  createdAt: string;
  updatedAt: string;
  version: string;
  cover: string; // gradient key
  previewUrl?: string;
  repoUrl?: string;
  demoUrl?: string;
  owned?: boolean; // installed by current user
  favorited?: boolean;
}

type ViewMode = 'discover' | 'mine' | 'installed' | 'create';

const CATEGORIES: Array<{ key: Category | 'all'; label: string; hint: string }> = [
  { key: 'all', label: 'All', hint: 'everything' },
  { key: 'boilerplate', label: 'Boilerplates', hint: 'full apps' },
  { key: 'starter', label: 'Starters', hint: 'kickstarts' },
  { key: 'plugin', label: 'Plugins', hint: 'extend' },
  { key: 'integration', label: 'Integrations', hint: '3rd-party' },
  { key: 'function', label: 'Functions', hint: 'edge fn' },
  { key: 'ui-kit', label: 'UI Kits', hint: 'components' },
  { key: 'schema', label: 'Schemas', hint: 'db models' },
  { key: 'workflow', label: 'Workflows', hint: 'automations' },
];

const CATEGORY_META: Record<Category, { label: string; color: string; bg: string }> = {
  boilerplate: { label: 'Boilerplate', color: 'var(--accent-text)', bg: 'var(--accent-bg)' },
  starter: { label: 'Starter', color: '#a78bfa', bg: 'rgba(139,92,246,0.14)' },
  plugin: { label: 'Plugin', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
  integration: { label: 'Integration', color: '#0ea5e9', bg: 'rgba(14,165,233,0.12)' },
  function: { label: 'Function', color: '#f59e0b', bg: 'rgba(245,158,11,0.14)' },
  schema: { label: 'Schema', color: '#ec4899', bg: 'rgba(236,72,153,0.12)' },
  'ui-kit': { label: 'UI Kit', color: '#8b5cf6', bg: 'rgba(139,92,246,0.12)' },
  workflow: { label: 'Workflow', color: '#14b8a6', bg: 'rgba(20,184,166,0.12)' },
};

const COVERS: Record<string, string> = {
  aurora: 'linear-gradient(135deg,#2a5fff 0%,#a38cff 35%,#f0a0c0 70%,#00e6a6 100%)',
  obsidian: 'linear-gradient(135deg,#0a0f17 0%,#1e293b 50%,#334155 100%)',
  neon: 'linear-gradient(135deg,#6654ff 0%,#00d2ff 50%,#1bff6b 100%)',
  sunset: 'linear-gradient(135deg,#ff6b35 0%,#f7931e 40%,#ffd23f 100%)',
  mint: 'linear-gradient(135deg,#059669 0%,#0fc2ee 50%,#a8ff78 100%)',
  orchid: 'linear-gradient(135deg,#8b5cf6 0%,#ec4899 50%,#f59e0b 100%)',
  ocean: 'linear-gradient(135deg,#0c4a6e 0%,#0ea5e9 50%,#67e8f9 100%)',
  crimson: 'linear-gradient(135deg,#991b1b 0%,#dc2626 50%,#fb7185 100%)',
  slate: 'linear-gradient(135deg,#334155 0%,#64748b 100%)',
  candy: 'linear-gradient(135deg,#ff6b9d 0%,#c084fc 50%,#818cf8 100%)',
};

// ── Seeded mock catalog — eye-friendly, diverse ────────────────────
const SEED: MarketplaceItem[] = [
  {
    id: 'bp-saas-pro', slug: 'saas-pro-boilerplate', title: 'SaaS Pro Boilerplate',
    shortDesc: 'Production SaaS with billing, teams, RBAC, and onboarding baked in.',
    longDesc: 'Everything a SaaS needs: multi-tenant auth, Stripe billing, team invites, RBAC policies, audit trail, email magic links, and a polished landing. Ships with Vortex DB + Auth + Storage prewired.',
    category: 'boilerplate', pricing: 'paid', priceCents: 4900,
    tags: ['saas', 'billing', 'multi-tenant', 'nextjs'], stack: ['Next.js 15', 'Vortex Auth', 'Stripe', 'Tailwind'],
    includes: ['Auth + RBAC', 'Billing & subscriptions', 'Team workspaces', 'Onboarding flow', 'Admin dashboard', 'Email templates'],
    publisher: { name: 'N.O Group', handle: 'nogroup', verified: true, avatar: 'NG' },
    stats: { installs: 3241, stars: 842, rating: 4.8, reviews: 96 }, featured: true, official: true,
    createdAt: '2025-11-02T10:00:00Z', updatedAt: '2026-01-15T10:00:00Z', version: '2.4.1', cover: 'aurora',
    previewUrl: '#', repoUrl: '#', demoUrl: '#',
  },
  {
    id: 'bp-chat-realtime', slug: 'realtime-chat-kit', title: 'Realtime Chat Kit',
    shortDesc: 'Slack-like chat with channels, presence, typing indicators, and file sharing.',
    longDesc: 'Realtime engine showcase: channels, threads, presence avatars, typing indicators, uploads, and vector search over history. Perfect base for community or support chat.',
    category: 'boilerplate', pricing: 'free', priceCents: null,
    tags: ['realtime', 'chat', 'presence', 'vector'], stack: ['Vortex Realtime', 'Vector', 'Storage', 'Next.js'],
    includes: ['Channels & DMs', 'Presence + typing', 'File attachments', 'Message search', 'Moderation hooks'],
    publisher: { name: 'Vortex Community', handle: 'community', verified: true, avatar: 'VC' },
    stats: { installs: 5124, stars: 1204, rating: 4.9, reviews: 142 }, featured: true, official: false,
    createdAt: '2025-10-18T10:00:00Z', updatedAt: '2026-01-20T10:00:00Z', version: '1.8.0', cover: 'neon',
  },
  {
    id: 'bp-ai-assistant', slug: 'ai-assistant-starter', title: 'AI Assistant Starter',
    shortDesc: 'ChatGPT-style assistant with RAG over your docs + function calling.',
    longDesc: 'RAG-native starter: ingest docs to Vector, stream completions via Functions, tool calling, and conversation history. BYO LLM key or use Vortex AI proxy.',
    category: 'starter', pricing: 'freemium', priceCents: 1900,
    tags: ['ai', 'rag', 'vector', 'openai'], stack: ['Vortex Vector', 'Functions', 'OpenAI', 'Next.js'],
    includes: ['RAG ingestion', 'Streaming chat', 'Tool calling', 'History & export', 'Cost tracking'],
    publisher: { name: 'Mira Labs', handle: 'miralabs', verified: true, avatar: 'ML' },
    stats: { installs: 2891, stars: 612, rating: 4.7, reviews: 78 }, featured: false, official: false,
    createdAt: '2025-09-12T10:00:00Z', updatedAt: '2026-01-08T10:00:00Z', version: '0.9.3', cover: 'mint',
  },
  {
    id: 'bp-ecom', slug: 'ecommerce-headless', title: 'Headless E-Commerce',
    shortDesc: 'Cart, checkout, inventory, and webhooks for Stripe — minimal & fast.',
    longDesc: 'Headless commerce with inventory tables, cart persistence, Stripe checkout, order webhooks, and admin CRUD. Great for physical or digital goods.',
    category: 'boilerplate', pricing: 'paid', priceCents: 3900,
    tags: ['ecommerce', 'stripe', 'inventory'], stack: ['Vortex DB', 'Storage', 'Webhooks', 'Remix'],
    includes: ['Cart & checkout', 'Inventory DB', 'Order lifecycle', 'Webhook dispatch', 'Admin panel'],
    publisher: { name: 'Cartwise', handle: 'cartwise', verified: true, avatar: 'CW' },
    stats: { installs: 1542, stars: 423, rating: 4.6, reviews: 41 }, featured: false, official: false,
    createdAt: '2025-12-01T10:00:00Z', updatedAt: '2026-01-12T10:00:00Z', version: '1.3.0', cover: 'sunset',
  },
  {
    id: 'pl-stripe', slug: 'stripe-payments-plugin', title: 'Stripe Payments Suite',
    shortDesc: 'Billing, subscriptions, trials, and webhook-verified entitlements.',
    longDesc: 'Drop-in billing: Stripe customers, subs, trials, proration, and DB-synced entitlements via Platform events + webhooks. Idempotent, replay-safe.',
    category: 'integration', pricing: 'free', priceCents: null,
    tags: ['payments', 'stripe', 'billing'], stack: ['Billing API', 'Webhooks', 'Platform'],
    includes: ['Customer + sub sync', 'Trials & coupons', 'Entitlement table', 'SSRF-safe webhooks'],
    publisher: { name: 'N.O Group', handle: 'nogroup', verified: true, avatar: 'NG' },
    stats: { installs: 8431, stars: 2103, rating: 4.9, reviews: 203 }, featured: true, official: true,
    createdAt: '2025-08-01T10:00:00Z', updatedAt: '2026-01-10T10:00:00Z', version: '3.0.0', cover: 'ocean',
  },
  {
    id: 'pl-resend', slug: 'resend-email-kit', title: 'Resend Email Kit',
    shortDesc: 'Transactional email with templates, queue + retry, and open tracking.',
    longDesc: 'Email infra: templates, queue with dead-letter, retry + backoff, and analytics. Swap Resend ↔ Postmark in one env flag.',
    category: 'plugin', pricing: 'free', priceCents: null,
    tags: ['email', 'queue', 'notifications'], stack: ['Notifications', 'Cron', 'Queue'],
    includes: ['Templates', 'Retry logic', 'Analytics', 'Unsub handling'],
    publisher: { name: 'Inkline', handle: 'inkline', verified: false, avatar: 'IL' },
    stats: { installs: 2311, stars: 334, rating: 4.5, reviews: 28 }, featured: false, official: false,
    createdAt: '2025-11-20T10:00:00Z', updatedAt: '2026-01-05T10:00:00Z', version: '1.1.2', cover: 'candy',
  },
  {
    id: 'fn-image-opt', slug: 'image-optimizer-fn', title: 'Image Optimizer Function',
    shortDesc: 'On-upload resize, AVIF/WebP, blur placeholder, and CDN cache control.',
    longDesc: 'Storage transform function: triggers on upload, generates responsive variants, and sets cache headers. Pairs with Media page.',
    category: 'function', pricing: 'free', priceCents: null,
    tags: ['media', 'storage', 'cdn'], stack: ['Functions', 'Storage', 'Sharp'],
    includes: ['AVIF/WebP', 'Responsive sizes', 'Blurhash', 'Cache headers'],
    publisher: { name: 'N.O Group', handle: 'nogroup', verified: true, avatar: 'NG' },
    stats: { installs: 4120, stars: 521, rating: 4.7, reviews: 62 }, featured: false, official: true,
    createdAt: '2025-10-05T10:00:00Z', updatedAt: '2026-01-03T10:00:00Z', version: '1.0.6', cover: 'slate',
  },
  {
    id: 'ui-admin', slug: 'admin-dashboard-ui', title: 'Admin Dashboard UI Kit',
    shortDesc: 'Glass-morphism dashboard shell — tables, filters, charts, and command palette.',
    longDesc: 'Our own dashboard shell as a kit: DataTable, filters, theme-aware charts, command palette, and RBAC-aware nav. Copy-paste friendly.',
    category: 'ui-kit', pricing: 'free', priceCents: null,
    tags: ['dashboard', 'admin', 'glass'], stack: ['React', 'Tailwind', 'Recharts'],
    includes: ['DataTable + filters', 'Charts', 'Command palette', 'Theme toggle'],
    publisher: { name: 'N.O Group', handle: 'nogroup', verified: true, avatar: 'NG' },
    stats: { installs: 2981, stars: 892, rating: 4.8, reviews: 74 }, featured: false, official: true,
    createdAt: '2025-12-10T10:00:00Z', updatedAt: '2026-01-18T10:00:00Z', version: '1.2.0', cover: 'obsidian',
  },
  {
    id: 'wf-onboard', slug: 'user-onboarding-workflow', title: 'User Onboarding Workflow',
    shortDesc: 'Welcome series: verify email → seed data → nudge if inactive.',
    longDesc: 'Workflow template: triggers on user.create, sends staged emails, seeds demo tables, and pings if no activity in 3 days.',
    category: 'workflow', pricing: 'free', priceCents: null,
    tags: ['onboarding', 'automation', 'cron'], stack: ['Cron', 'Webhooks', 'Auth hooks'],
    includes: ['Email series', 'Seed data', 'Inactivity nudge', 'Analytics events'],
    publisher: { name: 'Flowforge', handle: 'flowforge', verified: false, avatar: 'FF' },
    stats: { installs: 1620, stars: 211, rating: 4.4, reviews: 19 }, featured: false, official: false,
    createdAt: '2025-11-15T10:00:00Z', updatedAt: '2026-01-02T10:00:00Z', version: '0.8.0', cover: 'orchid',
  },
  {
    id: 'sc-marketplace', slug: 'marketplace-schema', title: 'Marketplace DB Schema',
    shortDesc: 'Listings, orders, payouts — normalized schema for your own marketplace.',
    longDesc: 'Normalized schema: listings, variants, orders, payouts, reviews, with RLS policies and search indexes. Use as your foundation.',
    category: 'schema', pricing: 'free', priceCents: null,
    tags: ['database', 'schema', 'marketplace'], stack: ['Postgres', 'RLS', 'Search'],
    includes: ['5 tables + indexes', 'RLS policies', 'Search vectors', 'Seed data'],
    publisher: { name: 'SchemaHub', handle: 'schemahub', verified: true, avatar: 'SH' },
    stats: { installs: 981, stars: 156, rating: 4.6, reviews: 22 }, featured: false, official: false,
    createdAt: '2025-12-05T10:00:00Z', updatedAt: '2026-01-14T10:00:00Z', version: '1.0.0', cover: 'crimson',
  },
  {
    id: 'bp-analytics', slug: 'analytics-starter', title: 'Analytics Starter',
    shortDesc: 'Event ingestion, funnels, retention, and export — PostHog-light.',
    longDesc: 'Ingest events via Notifications API, materialized funnels, and cohort queries. One-click deploy analytics for any Vortex app.',
    category: 'starter', pricing: 'paid', priceCents: 2900,
    tags: ['analytics', 'events', 'funnels'], stack: ['DB + MV', 'Cron', 'Realtime'],
    includes: ['Event ingestion', 'Funnels', 'Retention', 'Exports'],
    publisher: { name: 'Metric', handle: 'metric', verified: true, avatar: 'MT' },
    stats: { installs: 742, stars: 198, rating: 4.5, reviews: 18 }, featured: false, official: false,
    createdAt: '2025-10-22T10:00:00Z', updatedAt: '2026-01-09T10:00:00Z', version: '1.0.9', cover: 'ocean',
  },
  {
    id: 'pl-discord', slug: 'discord-notifier', title: 'Discord Notifier',
    shortDesc: 'Pipe audit/platform events to Discord — rich embeds, rate-limited.',
    longDesc: 'Notify via Platform → Discord embeds for deploys, billing, shield blocks, and moderation. Batch + dedupe included.',
    category: 'integration', pricing: 'free', priceCents: null,
    tags: ['discord', 'notifications', 'audit'], stack: ['Platform', 'Webhooks'],
    includes: ['Embed builder', 'Rate limiting', 'Filter rules'],
    publisher: { name: 'Hoopline', handle: 'hoopline', verified: false, avatar: 'HL' },
    stats: { installs: 1234, stars: 189, rating: 4.3, reviews: 15 }, featured: false, official: false,
    createdAt: '2025-09-30T10:00:00Z', updatedAt: '2025-12-20T10:00:00Z', version: '1.0.2', cover: 'slate',
  },
];

const STORAGE_KEY = 'vortex.marketplace.v1';
const FAVORITES_KEY = 'vortex.marketplace.favorites.v1';

function loadUserItems(): MarketplaceItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as MarketplaceItem[];
  } catch { return []; }
}
function saveUserItems(items: MarketplaceItem[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch {}
}
function loadFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return new Set(raw ? JSON.parse(raw) as string[] : []);
  } catch { return new Set(); }
}
function saveFavorites(s: Set<string>) {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...s])); } catch {}
}

// ── Helpers ──────────────────────────────────────────────────────────
function installsLabel(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}
function priceLabel(p: PricingKind, cents: number | null) {
  if (p === 'free') return 'Free';
  if (p === 'freemium') return cents ? `Free · $${(cents / 100).toFixed(0)} Pro` : 'Freemium';
  return cents ? `$${(cents / 100).toFixed(0)}` : 'Paid';
}

// ── Main Page ────────────────────────────────────────────────────────
export function MarketplacePage() {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [pricing, setPricing] = useState<PricingKind | 'all'>('all');
  const [sort, setSort] = useState<'trending' | 'popular' | 'newest' | 'rating' | 'price'>('trending');
  const [view, setView] = useState<ViewMode>('discover');
  const [userItems, setUserItems] = useState<MarketplaceItem[]>(() => loadUserItems());
  const [favorites, setFavorites] = useState<Set<string>>(() => loadFavorites());
  const [selected, setSelected] = useState<MarketplaceItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [installedIds, setInstalledIds] = useState<Set<string>>(() => {
    try {
      const r = localStorage.getItem('vortex.marketplace.installed.v1');
      return new Set(r ? JSON.parse(r) as string[] : []);
    } catch { return new Set(); }
  });

  // Persist user items
  useEffect(() => { saveUserItems(userItems); }, [userItems]);
  useEffect(() => { saveFavorites(favorites); }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem('vortex.marketplace.installed.v1', JSON.stringify([...installedIds])); } catch {}
  }, [installedIds]);

  const allItems = useMemo(() => {
    const merged = [...SEED, ...userItems];
    // annotate favorites/installed
    return merged.map(m => ({
      ...m,
      favorited: favorites.has(m.id),
      owned: installedIds.has(m.id),
    }));
  }, [userItems, favorites, installedIds]);

  const filtered = useMemo(() => {
    let list = [...allItems];
    if (view === 'mine') list = list.filter(i => userItems.some(u => u.id === i.id));
    if (view === 'installed') list = list.filter(i => installedIds.has(i.id));
    if (category !== 'all') list = list.filter(i => i.category === category);
    if (pricing !== 'all') list = list.filter(i => i.pricing === pricing);
    if (q.trim()) {
      const needle = q.toLowerCase();
      list = list.filter(i =>
        i.title.toLowerCase().includes(needle) ||
        i.shortDesc.toLowerCase().includes(needle) ||
        i.tags.some(t => t.includes(needle)) ||
        i.stack.some(s => s.toLowerCase().includes(needle)) ||
        i.publisher.name.toLowerCase().includes(needle) ||
        i.publisher.handle.toLowerCase().includes(needle)
      );
    }
    switch (sort) {
      case 'popular': list.sort((a, b) => b.stats.installs - a.stats.installs); break;
      case 'newest': list.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt)); break;
      case 'rating': list.sort((a, b) => b.stats.rating - a.stats.rating); break;
      case 'price': list.sort((a, b) => (a.priceCents ?? 0) - (b.priceCents ?? 0)); break;
      default: // trending: featured first, then installs * rating
        list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || (b.stats.installs * b.stats.rating) - (a.stats.installs * a.stats.rating));
    }
    return list;
  }, [allItems, view, category, pricing, q, sort, userItems, installedIds]);

  const toastOnce = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const install = useCallback(async (item: MarketplaceItem) => {
    // Simulate install — in prod: POST /v1/marketplace/:id/install -> clones boilerplate to Apps
    if (installedIds.has(item.id)) {
      toastOnce(`Already installed · open /apps/${item.slug}`);
      return;
    }
    // Try hit Apps API to create placeholder
    try {
      await api.post('/v1/apps', { name: item.slug, title: item.title }).catch(() => null);
    } catch {}
    setInstalledIds(prev => new Set([...prev, item.id]));
    toastOnce(`${item.title} installed → /apps/${item.slug}`);
  }, [installedIds, toastOnce]);

  const publishDefaults = useMemo(() => ({
    title: '', slug: '', shortDesc: '', longDesc: '', category: 'boilerplate' as Category,
    pricing: 'free' as PricingKind, price: '', tags: '', stack: '', previewUrl: '', repoUrl: '',
  }), []);

  const [draft, setDraft] = useState(publishDefaults);

  const handlePublish = useCallback(() => {
    if (!draft.title.trim() || !draft.slug.trim() || !draft.shortDesc.trim()) {
      toastOnce('Title, slug, and short description are required');
      return;
    }
    const slugOk = /^[a-z0-9-]+$/.test(draft.slug);
    if (!slugOk) { toastOnce('Slug: lowercase letters, numbers, hyphens only'); return; }
    const now = new Date().toISOString();
    const item: MarketplaceItem = {
      id: `user-${Date.now()}`,
      slug: draft.slug.trim(),
      title: draft.title.trim(),
      shortDesc: draft.shortDesc.trim(),
      longDesc: draft.longDesc.trim() || draft.shortDesc.trim(),
      category: draft.category,
      pricing: draft.pricing,
      priceCents: draft.pricing === 'free' ? null : Math.round(parseFloat(draft.price || '0') * 100) || null,
      tags: draft.tags.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6),
      stack: draft.stack.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6),
      includes: ['Community quality', 'Docs & changelog', 'Support via publisher'],
      publisher: { name: 'You', handle: 'you', verified: false, avatar: 'YO' },
      stats: { installs: 0, stars: 0, rating: 5.0, reviews: 0 },
      featured: false, official: false,
      createdAt: now, updatedAt: now, version: '0.1.0', cover: ['aurora', 'mint', 'neon', 'orchid'][Math.floor(Math.random() * 4)]!,
    };
    setUserItems(prev => [item, ...prev]);
    setDraft(publishDefaults);
    setView('discover');
    setCategory(item.category);
    toastOnce(`Published ${item.title} · ${item.pricing === 'free' ? 'Free' : priceLabel(item.pricing as PricingKind, item.priceCents)}`);
  }, [draft, publishDefaults, toastOnce]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle
          title="Marketplace"
          accent="Boilerplates & more"
          subtitle="Free & paid starters, plugins, and integrations — built by Vortex and the community. One click to install into your project."
        />
        <div className="flex items-center gap-2">
          <Chip tone="default">{allItems.length} listings</Chip>
          <Chip tone="green">{allItems.filter(i => i.pricing === 'free').length} free</Chip>
          <Chip tone="cyan">{SEED.filter(i => i.official).length} official</Chip>
        </div>
      </div>

      {/* Publisher CTA */}
      <div className="glass flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: 'var(--accent-bg)', border: '1px solid var(--accent-border)', color: 'var(--accent-text)' }}>
            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M12 5l3 5h5l-4 3 1 5-5-4-5 4 1-5-4-3h5z" /></svg>
          </div>
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Publish your boilerplate</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>Ship free or paid · keep 85% · Vortex handles installs & updates</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <GlassButton onClick={() => setView('mine')}>My listings · {userItems.length}</GlassButton>
          <GradientButton onClick={() => setView('create')}>Publish</GradientButton>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {([
          { k: 'discover', l: 'Discover' },
          { k: 'mine', l: 'My listings' },
          { k: 'installed', l: 'Installed' },
          { k: 'create', l: 'Create' },
        ] as const).map(t => (
          <button
            key={t.k}
            onClick={() => setView(t.k)}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition ${view === t.k ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] border-[var(--accent-border)]' : 'border-glass bg-glass text-muted hover:text-primary'}`}
          >
            {t.l}
          </button>
        ))}
        <span className="ml-2 hidden sm:inline text-xs text-faint">Vortex users publish free or paid — you decide.</span>
      </div>

      {/* Create / Publish form */}
      {view === 'create' ? (
        <GlassCard className="p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Publish a boilerplate</h3>
            <Chip tone="default">Free or paid — you choose</Chip>
          </div>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Boilerplates are full apps (DB schema + auth + functions + UI). Plugins & integrations are smaller add-ons. Everything can be free, paid, or freemium.
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Title</label>
              <input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. SaaS billing starter" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Slug (app name)</label>
              <input value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value })} placeholder="saas-billing-starter" className="input-vortex w-full px-3 py-2.5 font-mono text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Short description</label>
              <input value={draft.shortDesc} onChange={e => setDraft({ ...draft, shortDesc: e.target.value })} placeholder="One line — what it does and for whom" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Long description (markdown friendly)</label>
              <textarea value={draft.longDesc} onChange={e => setDraft({ ...draft, longDesc: e.target.value })} rows={4} placeholder="What’s inside, setup steps, what’s included…" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Category</label>
              <select value={draft.category} onChange={e => setDraft({ ...draft, category: e.target.value as Category })} className="input-vortex w-full px-3 py-2.5 text-sm">
                {CATEGORIES.filter(c => c.key !== 'all').map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Pricing</label>
              <select value={draft.pricing} onChange={e => setDraft({ ...draft, pricing: e.target.value as PricingKind })} className="input-vortex w-full px-3 py-2.5 text-sm">
                <option value="free">Free</option>
                <option value="paid">Paid (one-time)</option>
                <option value="freemium">Freemium (free + Pro upsell)</option>
              </select>
            </div>
            {draft.pricing !== 'free' && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Price USD {draft.pricing === 'freemium' ? '(Pro tier)' : ''}</label>
                <input value={draft.price} onChange={e => setDraft({ ...draft, price: e.target.value })} placeholder="29" inputMode="decimal" className="input-vortex w-full px-3 py-2.5 text-sm" />
              </div>
            )}
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Tags (comma separated)</label>
              <input value={draft.tags} onChange={e => setDraft({ ...draft, tags: e.target.value })} placeholder="saas, billing, nextjs" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Tech stack (comma separated)</label>
              <input value={draft.stack} onChange={e => setDraft({ ...draft, stack: e.target.value })} placeholder="Next.js, Vortex Auth, Stripe" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Preview URL (optional)</label>
              <input value={draft.previewUrl} onChange={e => setDraft({ ...draft, previewUrl: e.target.value })} placeholder="https://demo.yourapp.com" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-muted">Repo URL (optional)</label>
              <input value={draft.repoUrl} onChange={e => setDraft({ ...draft, repoUrl: e.target.value })} placeholder="https://github.com/you/repo" className="input-vortex w-full px-3 py-2.5 text-sm" />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <GradientButton onClick={handlePublish}>Publish to Marketplace</GradientButton>
            <GlassButton onClick={() => { setDraft(publishDefaults); setView('discover'); }}>Cancel</GlassButton>
            <span className="ml-2 self-center text-xs text-faint">Publishes locally (localStorage) in this preview. Wire to POST /v1/marketplace in prod.</span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              { t: 'Free', d: 'Max reach. Best for community, lead gen, and portfolio.' },
              { t: 'Paid', d: 'One-time price. You set it, Vortex takes 15%.' },
              { t: 'Freemium', d: 'Free core + paid Pro. Great for upsell & trials.' },
            ].map(x => (
              <div key={x.t} className="rounded-xl border p-4" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{x.t}</div>
                <div className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{x.d}</div>
              </div>
            ))}
          </div>
        </GlassCard>
      ) : (
        <>
          {/* Search + filters */}
          <div className="glass p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 lg:max-w-[520px]">
                <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="var(--text-faint)" strokeWidth={1.8}><circle cx={11} cy={11} r={6} /><path d="M15.5 15.5L21 21" /></svg>
                <input
                  value={q}
                  onChange={e => setQ(e.target.value)}
                  placeholder="Search boilerplates, plugins, stacks, publishers…"
                  className="input-vortex w-full pl-9 pr-3 py-2.5 text-sm"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={pricing} onChange={e => setPricing(e.target.value as PricingKind | 'all')} className="input-vortex px-3 py-2 text-xs">
                  <option value="all">All pricing</option>
                  <option value="free">Free only</option>
                  <option value="paid">Paid</option>
                  <option value="freemium">Freemium</option>
                </select>
                <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="input-vortex px-3 py-2 text-xs">
                  <option value="trending">Trending</option>
                  <option value="popular">Most installed</option>
                  <option value="newest">Newest</option>
                  <option value="rating">Top rated</option>
                  <option value="price">Price</option>
                </select>
                <GlassButton onClick={() => { setQ(''); setCategory('all'); setPricing('all'); setSort('trending'); }}>Reset</GlassButton>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {CATEGORIES.map(c => (
                <button
                  key={c.key}
                  onClick={() => setCategory(c.key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${category === c.key ? 'bg-[var(--accent-bg)] text-[var(--accent-text)] border-[var(--accent-border)]' : 'border-glass bg-glass text-muted hover:text-primary'}`}
                  title={c.hint}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { k: 'Listings', v: String(allItems.length) },
              { k: 'Free start', v: String(allItems.filter(i => i.pricing === 'free').length) },
              { k: 'Avg rating', v: (allItems.reduce((a, b) => a + b.stats.rating, 0) / Math.max(1, allItems.length)).toFixed(1) + '★' },
              { k: 'Total installs', v: installsLabel(allItems.reduce((a, b) => a + b.stats.installs, 0)) },
            ].map(s => (
              <div key={s.k} className="glass p-4">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-muted">{s.k}</div>
                <div className="mt-1 text-lg font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>{s.v}</div>
              </div>
            ))}
          </div>

          {/* Featured */}
          {view === 'discover' && category === 'all' && !q && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-muted">Featured</h3>
                <Chip tone="blue">Staff picks</Chip>
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {allItems.filter(i => i.featured).slice(0, 2).map(item => (
                  <button
                    key={`feat-${item.id}`}
                    onClick={() => setSelected(item)}
                    className="group relative overflow-hidden rounded-[16px] border text-left transition hover:-translate-y-0.5"
                    style={{ borderColor: 'var(--glass-border)', background: 'var(--glass-bg)', boxShadow: 'var(--shadow-glass)' }}
                  >
                    <div className="h-28 w-full" style={{ background: COVERS[item.cover] }} />
                    <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-t from-black/35 to-transparent" />
                    <div className="absolute left-4 top-4 flex items-center gap-2">
                      <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-slate-800">FEATURED</span>
                      {item.official && <span className="rounded-full bg-black/40 px-2 py-1 text-[10px] font-medium text-white backdrop-blur">Official</span>}
                    </div>
                    <div className="p-4">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: CATEGORY_META[item.category].bg, color: CATEGORY_META[item.category].color, border: `1px solid ${CATEGORY_META[item.category].bg}` }}>{CATEGORY_META[item.category].label}</span>
                        <span className="rounded-full border bg-glass px-2 py-0.5 text-[10px] font-medium text-primary">{priceLabel(item.pricing, item.priceCents)}</span>
                        <span className="ml-auto text-[11px] text-muted">★ {item.stats.rating.toFixed(1)} · {installsLabel(item.stats.installs)} installs</span>
                      </div>
                      <div className="mt-2 text-[15px] font-semibold leading-tight" style={{ color: 'var(--text-primary)' }}>{item.title}</div>
                      <div className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{item.shortDesc}</div>
                      <div className="mt-3 flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: 'var(--spectrum-soft)' }}>{item.publisher.avatar}</span>
                        <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>{item.publisher.name}</span>
                        {item.publisher.verified && <span className="rounded-full bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-500">✓ verified</span>}
                        <span className="ml-auto text-xs font-medium text-[var(--accent-text)]">View →</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Grid */}
          {filtered.length === 0 ? (
            <GlassCard className="p-10 text-center">
              <div className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
                {view === 'mine' ? 'No listings yet — publish your first boilerplate.' : view === 'installed' ? 'Nothing installed yet — browse and hit Install.' : 'No results — try a broader search or different filters.'}
              </div>
              <div className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                {view === 'mine' ? 'You keep 85% on paid sales · free listings get featured faster.' : 'Tip: try “ai”, “stripe”, or “realtime”'}
              </div>
              <div className="mt-4 flex justify-center gap-2">
                {view === 'mine' ? <GradientButton onClick={() => setView('create')}>Create listing</GradientButton> : <GlassButton onClick={() => { setQ(''); setCategory('all'); }}>Clear filters</GlassButton>}
              </div>
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map(item => (
                <article
                  key={item.id}
                  className="group relative flex flex-col overflow-hidden rounded-[16px] border transition hover:-translate-y-0.5"
                  style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', boxShadow: 'var(--shadow-glass)' }}
                >
                  {/* Cover */}
                  <button onClick={() => setSelected(item)} className="relative h-32 w-full overflow-hidden text-left">
                    <div className="absolute inset-0" style={{ background: COVERS[item.cover] }} />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-black/5 to-transparent" />
                    {/* top badges */}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-slate-800">{CATEGORY_META[item.category].label.toUpperCase()}</span>
                      {item.featured && <span className="rounded-full bg-[var(--accent-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)] border border-[var(--accent-border)]">Featured</span>}
                      {item.official && <span className="rounded-full bg-black/30 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">Official</span>}
                    </div>
                    {/* price pill */}
                    <div className="absolute right-3 top-3 rounded-full border bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-slate-900 shadow-sm">
                      {priceLabel(item.pricing, item.priceCents)}
                    </div>
                    {/* centered icon */}
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10 backdrop-blur">
                        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.8} opacity={0.92}>
                          {item.category === 'boilerplate' || item.category === 'starter'
                            ? <path d="M3 7l9-4 9 4-9 4-9-4z M3 12l9 4 9-4 M3 17l9 4 9-4" strokeLinejoin="round" />
                            : item.category === 'integration'
                              ? <><circle cx={12} cy={12} r={9} /><path d="M8 12h8M12 8v8" /></>
                              : item.category === 'function'
                                ? <><rect x={7} y={7} width={10} height={10} rx={2} /><path d="M12 7v10M7 12h10" /></>
                                : <><rect x={4} y={4} width={16} height={16} rx={3} /><path d="M8 9h8M8 13h5" /></>}
                        </svg>
                      </div>
                    </div>
                  </button>

                  {/* Body */}
                  <div className="flex flex-1 flex-col p-4">
                    <button onClick={() => setSelected(item)} className="text-left">
                      <h3 className="line-clamp-1 text-sm font-semibold leading-tight group-hover:text-[var(--accent-text)]" style={{ color: 'var(--text-primary)' }}>
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 min-h-[36px] text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {item.shortDesc}
                      </p>
                    </button>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {item.tags.slice(0, 3).map(t => (
                        <span key={t} className="rounded-full border bg-glass px-2 py-0.5 text-[10px] font-medium text-muted">{t}</span>
                      ))}
                      {item.tags.length > 3 && <span className="px-1 py-0.5 text-[10px] text-faint">+{item.tags.length - 3}</span>}
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t pt-3" style={{ borderColor: 'var(--glass-border)' }}>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: 'var(--spectrum-soft)' }}>{item.publisher.avatar}</span>
                      <span className="min-w-0 flex-1 truncate text-xs" style={{ color: 'var(--text-secondary)' }}>{item.publisher.name}</span>
                      {item.publisher.verified && <span className="shrink-0 rounded-full bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-500">✓</span>}
                      <span className="shrink-0 text-[10px] text-faint">v{item.version}</span>
                    </div>

                    <div className="mt-2 flex items-center gap-3 text-[11px] text-muted">
                      <span className="inline-flex items-center gap-1">★ {item.stats.rating.toFixed(1)} <span className="text-faint">({item.stats.reviews})</span></span>
                      <span>·</span>
                      <span>{installsLabel(item.stats.installs)} installs</span>
                      <span className="ml-auto text-[10px] text-faint">{formatDateTime(item.updatedAt).slice(0, 10)}</span>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <GradientButton onClick={() => void install(item)} className="flex-1 justify-center gap-1 py-2 text-xs">
                        {installedIds.has(item.id) ? 'Open →' : item.pricing === 'free' ? 'Use for free' : 'Install'}
                      </GradientButton>
                      <button
                        onClick={() => toggleFavorite(item.id)}
                        aria-label={item.favorited ? 'Remove from favorites' : 'Save to favorites'}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${item.favorited ? 'bg-rose-500/10 border-rose-500/20 text-rose-500' : 'bg-glass border-glass text-muted hover:text-primary'}`}
                      >
                        <svg width={16} height={16} viewBox="0 0 24 24" fill={item.favorited ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8}><path d="M20.8 8.6c0-2.8-2.2-5-5-5-1.6 0-3 0.8-3.8 2-0.8-1.2-2.2-2-3.8-2-2.8 0-5 2.2-5 5 0 5.2 8.8 9.4 8.8 9.4s8.8-4.2 8.8-9.4z" /></svg>
                      </button>
                      <GlassButton onClick={() => setSelected(item)} className="shrink-0 px-3 py-2 text-xs">Details</GlassButton>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Install hint */}
          <div className="glass flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>How installs work</span>
              {' · '}Free boilerplates clone instantly to <span className="font-mono text-primary">/apps/&lt;slug&gt;</span> (DB tables + storage + functions wired). Paid items unlock after checkout — publishers keep 85%.
            </div>
            <Chip tone="default">Free forever for community publishers</Chip>
          </div>
        </>
      )}

      {/* Detail drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-[var(--overlay)] backdrop-blur-sm" onClick={() => setSelected(null)} />
          <div className="relative ml-auto flex h-full w-full max-w-[720px] flex-col overflow-hidden border-l bg-[var(--surface)] shadow-2xl" style={{ borderColor: 'var(--glass-border)' }}>
            {/* cover */}
            <div className="relative h-44 shrink-0">
              <div className="absolute inset-0" style={{ background: COVERS[selected.cover] }} />
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />
              <button onClick={() => setSelected(null)} className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border bg-black/25 text-white backdrop-blur hover:bg-black/35" aria-label="Close">×</button>
              <div className="absolute bottom-0 w-full p-5">
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900">{CATEGORY_META[selected.category].label}</span>
                  <span className="rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur border border-white/10">{priceLabel(selected.pricing, selected.priceCents)}</span>
                  {selected.official && <span className="rounded-full bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-white">Official</span>}
                  {selected.featured && <span className="rounded-full bg-[var(--accent-bg)] px-2.5 py-1 text-[11px] font-semibold text-white border border-white/20">Featured</span>}
                  <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-800">v{selected.version}</span>
                </div>
                <h2 className="mt-3 text-xl font-semibold tracking-tight text-white drop-shadow">{selected.title}</h2>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-white/85">{selected.longDesc}</p>
              </div>
            </div>

            {/* body scroll */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* action bar */}
              <div className="flex flex-wrap gap-2">
                <GradientButton onClick={() => void install(selected)} className="px-6">
                  {installedIds.has(selected.id) ? 'Open in Apps' : selected.pricing === 'free' ? 'Use for free →' : selected.pricing === 'freemium' ? 'Start free →' : `Buy ${priceLabel(selected.pricing, selected.priceCents)} →`}
                </GradientButton>
                <GlassButton onClick={() => toggleFavorite(selected.id)}>{selected.favorited ? '♥ Saved' : '♡ Save'}</GlassButton>
                {selected.demoUrl && <a href={selected.demoUrl} target="_blank" rel="noreferrer" className="btn-glass inline-flex items-center px-4 py-2 text-sm">Live demo ↗</a>}
                {selected.repoUrl && <a href={selected.repoUrl} target="_blank" rel="noreferrer" className="btn-glass inline-flex items-center px-4 py-2 text-sm">Repo ↗</a>}
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[
                  { k: 'Installs', v: installsLabel(selected.stats.installs) },
                  { k: 'Rating', v: `${selected.stats.rating.toFixed(1)} ★ (${selected.stats.reviews})` },
                  { k: 'Updated', v: formatDateTime(selected.updatedAt).slice(0, 10) },
                ].map(s => (
                  <div key={s.k} className="rounded-xl border p-3 text-center" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)' }}>
                    <div className="text-[10px] font-semibold uppercase tracking-widest text-muted">{s.k}</div>
                    <div className="mt-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{s.v}</div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: 'var(--spectrum-soft)' }}>{selected.publisher.avatar}</span>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{selected.publisher.name} {selected.publisher.verified && <span className="rounded-full bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-500">✓ verified</span>}</div>
                  <div className="text-xs font-mono text-muted">@{selected.publisher.handle} · publisher keeps 85% on paid</div>
                </div>
                <span className="ml-auto text-xs text-faint">Includes updates & support</span>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-widest text-muted">What’s inside</div>
                <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {selected.includes.map(x => (
                    <li key={x} className="flex items-center gap-2 rounded-xl border p-3 text-xs" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--text-secondary)' }}>
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">✓</span> {x}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-muted">Tech stack</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selected.stack.map(s => <span key={s} className="rounded-full border bg-glass px-2.5 py-1 text-xs text-muted">{s}</span>)}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-widest text-muted">Tags</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selected.tags.map(t => <span key={t} className="rounded-full border bg-glass px-2.5 py-1 text-xs text-muted">#{t}</span>)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border p-4" style={{ background: 'var(--canvas-soft)', borderColor: 'var(--glass-border)' }}>
                <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>Pricing — free or paid, your call</div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  This listing is <span className="font-semibold text-primary">{priceLabel(selected.pricing, selected.priceCents)}</span>.
                  {selected.pricing === 'free'
                    ? ' No checkout — installs instantly. Creator gets visibility and installs.'
                    : selected.pricing === 'paid'
                      ? ' One-time purchase. Updates included. Vortex handles checkout, creator keeps 85%.'
                      : ' Free core + optional Pro upgrade. Great for trials and upsell.'}
                  {' '}Verified publishers are reviewed by Vortex.
                </p>
                {selected.pricing !== 'free' && (
                  <div className="mt-3 flex gap-2">
                    <GradientButton onClick={() => toastOnce(`Checkout for ${selected.title} — integrate Stripe in prod → /v1/marketplace/${selected.id}/checkout`)}>Checkout</GradientButton>
                    <GlassButton onClick={() => toastOnce('Added to wishlist')}>Wishlist</GlassButton>
                  </div>
                )}
              </div>

              <div className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Versions · changelog · reviews · support thread — coming next. For now, installs clone to Apps and you own the code.
              </div>
            </div>

            <div className="border-t p-4" style={{ borderColor: 'var(--glass-border)', background: 'var(--glass-bg)' }}>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted">All boilerplates are audited for secrets & run as your app. Removing? Just delete the app.</span>
                <GlassButton onClick={() => setSelected(null)}>Close</GlassButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
          <div className="rounded-full border bg-[var(--surface)] px-4 py-2 text-sm shadow-xl" style={{ borderColor: 'var(--glass-border)', color: 'var(--text-primary)' }}>{toast}</div>
        </div>
      )}

      {/* Hint for future server */}
      {import.meta.env.DEV && <div className="hidden" />}
    </div>
  );
}

// ── Preview component for docs (optional export) ───────────────────
export const MARKETPLACE_SEED_COUNT = SEED.length;
