import { useState, useEffect } from 'react';
import { AuthModal } from './AuthModal';
import { ThemeToggle } from './ThemeToggle';
import type { AuthSession } from '../lib/api';

/**
 * Vortex — Minimal Landing Site (refactored 2026-12-22).
 * Tri-theme enabled, eye-friendly professional edition.
 */

type Page = 'home' | 'features' | 'architecture' | 'pricing' | 'docs' | 'legal' | 'notfound';

const PAGE_IDS: Page[] = ['home', 'features', 'architecture', 'pricing', 'docs', 'legal', 'notfound'];

function pageFromHash(): Page {
  const hash = window.location.hash.replace(/^#\/?/, '') as Page;
  if (!hash || hash === 'home') return 'home';
  return PAGE_IDS.includes(hash) ? hash : 'home';
}

export function LandingPage({ onAuthSuccess }: { onAuthSuccess: (session: AuthSession) => void }) {
  const [page, setPage] = useState<Page>(() => (typeof window !== 'undefined' ? pageFromHash() : 'home'));
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [showTop, setShowTop] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setShowTop(window.scrollY > 400);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(max > 0 ? (window.scrollY / max) * 100 : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navigate = (id: Page) => {
    window.location.hash = `#/${id}`;
    setPage(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--canvas)', color: 'var(--text-primary)' }}>
      <div className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-transparent">
        <div
          className="h-full bg-gradient-to-r from-[var(--focus)] to-sky-400 transition-[width] duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>
      <LandingBackground />
      <Navbar
        onNavigate={navigate}
        onSignIn={() => openAuth('login')}
        onSignUp={() => openAuth('signup')}
        activePage={page}
      />
      <main className="relative z-10">
        {page === 'home' && (
          <>
            <Hero onSignUp={() => openAuth('signup')} onNavigate={navigate} />
            <HomeFeatures onNavigate={navigate} onSignUp={() => openAuth('signup')} />
          </>
        )}
        {page === 'features' && <Features />}
        {page === 'architecture' && <Architecture />}
        {page === 'pricing' && <Pricing onSignUp={() => openAuth('signup')} />}
        {page === 'docs' && <Documentation />}
        {page === 'legal' && <Legal />}
        {page === 'notfound' && <NotFound />}
      </main>
      <Footer onNavigate={navigate} onSignIn={() => openAuth('login')} onSignUp={() => openAuth('signup')} />
      {authOpen && (
        <AuthModal
          open={authOpen}
          onClose={() => setAuthOpen(false)}
          onAuthSuccess={(s: AuthSession) => { setAuthOpen(false); onAuthSuccess(s); }}
        />
      )}
      {showTop && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-6 right-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border backdrop-blur-md transition hover:scale-105"
          style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--text-primary)' }}
          aria-label="Back to top"
        >
          ↑
        </button>
      )}
    </div>
  );
}

function VortexLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`gradient-ring ${className} rounded-xl`}>
      <div className="flex h-full w-full items-center justify-center rounded-[10px]" style={{ background: 'var(--surface)' }}>
        <img src="/logo.png" alt="Vortex" className="h-6 w-6 object-contain" />
      </div>
    </div>
  );
}

function LandingBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-90">
      <div className="bg-grid-map absolute inset-0" />
      <div className="bg-mesh absolute inset-0" />
    </div>
  );
}

function Navbar({
  onNavigate,
  onSignIn,
  onSignUp,
  activePage,
}: {
  onNavigate: (page: Page) => void;
  onSignIn: () => void;
  onSignUp: () => void;
  activePage: Page;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const navItems: { id: Page; label: string }[] = [
    { id: 'features', label: 'Features' },
    { id: 'architecture', label: 'Architecture' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'docs', label: 'Docs' },
    { id: 'legal', label: 'Legal' },
  ];

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${scrolled ? 'glass border-b' : 'bg-transparent border-transparent'}`}
      style={scrolled ? { borderColor: 'var(--glass-border)' } : undefined}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
        <button onClick={() => onNavigate('home')} className="flex items-center gap-3">
          <VortexLogo className="h-9 w-9" />
          <span className="text-gradient text-xl font-bold tracking-tight">Vortex</span>
        </button>

        <div className="hidden items-center gap-1 lg:flex">
          <button
            onClick={() => onNavigate('home')}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition ${activePage === 'home' ? '' : ''}`}
            style={activePage === 'home' ? { background: 'var(--accent-bg)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }}
          >
            Home
          </button>
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className="rounded-lg px-3 py-2 text-sm font-medium transition"
              style={activePage === item.id ? { background: 'var(--accent-bg)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          <ThemeToggle variant="pill" />
          <button onClick={onSignIn} className="btn-glass !py-2 !px-4 text-sm">Sign In</button>
          <button onClick={onSignUp} className="btn-kinetic !py-2 !px-4 text-sm">Get Started</button>
        </div>

        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border lg:hidden"
          style={{ background: 'var(--surface)', borderColor: 'var(--stroke)', color: 'var(--text-muted)' }}
          aria-label="Toggle menu"
        >
          {mobileOpen ? (
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 6L6 18M6 6l12 12" /></svg>
          ) : (
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M3 12h18M3 6h18M3 18h18" /></svg>
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="glass border-t lg:hidden" style={{ borderColor: 'var(--glass-border)' }}>
          <div className="max-h-[70vh] overflow-y-auto p-4">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => { onNavigate(item.id); setMobileOpen(false); }}
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm transition"
                style={activePage === item.id ? { background: 'var(--accent-bg)', color: 'var(--accent-text)' } : { color: 'var(--text-muted)' }}
              >
                {item.label}
              </button>
            ))}
            <div className="mt-4 flex items-center justify-between border-t pt-4" style={{ borderColor: 'var(--stroke)' }}>
              <ThemeToggle variant="pill" />
              <span className="text-xs" style={{ color: 'var(--text-faint)' }}>Theme</span>
            </div>
            <div className="mt-3 flex gap-2 border-t pt-4" style={{ borderColor: 'var(--stroke)' }}>
              <button onClick={() => { onSignIn(); setMobileOpen(false); }} className="btn-glass flex-1 !py-2.5 !px-4 text-sm">Sign In</button>
              <button onClick={() => { onSignUp(); setMobileOpen(false); }} className="btn-kinetic flex-1 !py-2.5 !px-4 text-sm">Get Started</button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}

function Hero({ onSignUp, onNavigate }: { onSignUp: () => void; onNavigate: (page: Page) => void }) {
  return (
    <section id="home" className="relative z-10 flex min-h-screen flex-col items-center justify-center px-6 pt-24 text-center">
      <div className="relative mb-8">
        <div className="absolute inset-0 animate-glow-breathe rounded-full blur-3xl opacity-30" style={{ background: 'var(--spectrum-soft)' }} />
        <div className="relative"><VortexLogo className="h-24 w-24 animate-fade-in" /></div>
      </div>
      <p className="mb-6 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium backdrop-blur-md animate-fade-in" style={{ background: 'var(--accent-bg)', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' }}>
        <span className="status-dot status-live" /> v1.0.0 Launch — Now Live · Production-Ready
      </p>
      <h1 className="mx-auto max-w-4xl text-5xl font-bold leading-[0.95] tracking-tight sm:text-6xl md:text-7xl animate-fade-in">
        <span className="text-gradient">Build backends at</span><br /><span style={{ color: 'var(--text-primary)' }}>the speed of thought.</span>
      </h1>
      <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed animate-fade-in" style={{ color: 'var(--text-muted)' }}>
        Vortex is the proprietary BaaS by N.O Group — auth, databases, object storage, and realtime sync in one professional console. Deploy in minutes, scale to millions.
      </p>
      <div className="mt-10 flex flex-col items-center gap-4 sm:flex-row animate-fade-in">
        <button onClick={onSignUp} className="btn-kinetic !px-8 !py-4 text-base shadow-lg">Start Building Free</button>
        <button onClick={() => onNavigate('pricing')} className="btn-glass !px-8 !py-4 text-base">View Pricing</button>
      </div>
      <div className="mt-16 flex flex-wrap items-center justify-center gap-8 sm:gap-12">
        {[
          { value: '<50ms', label: 'Realtime latency' },
          { value: '99.9%', label: 'Uptime SLA' },
          { value: '4', label: 'Core services' },
          { value: '∞', label: 'Scalable' },
        ].map((stat) => (
          <div key={stat.label} className="text-center">
            <div className="text-gradient text-2xl font-bold">{stat.value}</div>
            <div className="mt-1 text-xs font-medium" style={{ color: 'var(--text-faint)' }}>{stat.label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

function HomeFeatures({ onNavigate, onSignUp }: { onNavigate: (page: Page) => void; onSignUp: () => void }) {
  const preview = [
    { icon: IconAuth, title: 'Authentication', desc: 'JWT, bcrypt, RBAC — complete auth from scratch.' },
    { icon: IconDatabase, title: 'Database', desc: 'Dynamic CRUD over PostgreSQL with 8 filter operators.' },
    { icon: IconStorage, title: 'Storage', desc: 'Cloudflare R2 with HMAC-signed presigned URLs.' },
    { icon: IconRealtime, title: 'Realtime', desc: 'Sub-50ms WebSocket pub/sub for live data feeds.' },
  ];
  return (
    <section className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-gradient text-xs font-semibold uppercase tracking-widest">Platform</span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl" style={{ color: 'var(--text-primary)' }}>Everything you need, nothing you don't</h2>
          <p className="mt-4 text-base sm:text-lg" style={{ color: 'var(--text-muted)' }}>Four core services, one unified platform. No separate providers, no glue code.</p>
        </div>
        <div className="mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {preview.map((feature) => {
            const Icon = feature.icon;
            return (
              <button key={feature.title} onClick={() => onNavigate('features')} className="glass group p-6 text-left transition-all duration-300 hover:shadow-lg text-left">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: 'var(--accent-bg)', color: 'var(--accent-text)', border: '1px solid var(--accent-border)' }}><Icon className="h-6 w-6" /></div>
                <h3 className="mb-2 text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{feature.title}</h3>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{feature.desc}</p>
              </button>
            );
          })}
        </div>
        <div className="mt-12 text-center">
          <button onClick={() => onNavigate('features')} className="btn-glass !px-6 !py-3 text-sm">Explore all features</button>
        </div>
        <div className="mx-auto mt-20 max-w-5xl">
          <div className="glass relative overflow-hidden p-12 text-center sm:p-16">
            <div className="absolute -top-20 left-1/2 -translate-x-1/2 h-40 w-80 rounded-full blur-3xl opacity-20 animate-glow-breathe" style={{ background: 'var(--spectrum-soft)' }} />
            <div className="relative">
              <VortexLogo className="mx-auto h-16 w-16 mb-6" />
              <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl" style={{ color: 'var(--text-primary)' }}>Ready to build your backend?</h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>Get started in minutes — no credit card required. Deploy your first project today.</p>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button onClick={onSignUp} className="btn-kinetic !px-8 !py-4 text-base">Start Building Free</button>
                <button onClick={() => onNavigate('pricing')} className="btn-glass !px-8 !py-4 text-base">View Pricing</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// Icons
function IconAuth({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M12 11a3 3 0 100-6 3 3 0 000 6z" /><path d="M5 21a7 7 0 0114 0" /></svg>; }
function IconDatabase({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>; }
function IconStorage({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M21 8v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8" /><path d="M2 8l10-5 10 5-10 5L2 8z" /></svg>; }
function IconRealtime({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M2 12h4l3-8 4 16 3-8h6" strokeLinecap="round" strokeLinejoin="round" /></svg>; }
function IconShield({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6l8-4z" /></svg>; }
function IconConsole({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7 8l4 4-4 4M13 16h4" /></svg>; }
function IconBook({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M4 19.5A2.5 2.5 0 016.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" /></svg>; }
function IconKey({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M14 7a4 4 0 11-8 0 4 4 0 018 0z" /><path d="M14 7l6 6" /><path d="M17 14l-2 2 2 2 2-2z" /></svg>; }
function IconCode({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M16 18l6-6-6-6" /><path d="M8 6l-6 6 6 6" /></svg>; }
function IconUpload({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M12 16V3M12 3l-5 5M12 3l5 5" /><path d="M2 17v3a2 2 0 002 2h16a2 2 0 002-2v-3" /></svg>; }
function IconDeploy({ className = '' }: { className?: string }) { return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M12 2v20M2 12h20" /><circle cx="12" cy="12" r="4" /></svg>; }
function IconCheck({ className = '', style }: { className?: string; style?: React.CSSProperties }) { return <svg className={className} style={style} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M5 13l4 4L19 7" /></svg>; }

function Features() {
  const features = [
    { icon: IconAuth, title: 'Authentication', description: 'Complete auth with JWT, bcrypt, RBAC, magic links, 2FA, and passkeys.', points: ['JWT + refresh tokens', 'RBAC 3 roles', '2FA & WebAuthn'] },
    { icon: IconDatabase, title: 'Database', description: 'Dynamic CRUD over PostgreSQL with 8 operators, RLS policies, and realtime triggers.', points: ['8 filter operators', 'Row-level security', 'RBAC + tenancy', 'SQL console + EXPLAIN'] },
    { icon: IconRealtime, title: 'Realtime', description: 'WebSocket hub with durable replay, presence, typing, and multi-node Redis fan-out.', points: ['<50ms fan-out', 'Durable replay', 'Presence + typing', 'Redis bridge'] },
    { icon: IconStorage, title: 'Storage', description: 'R2/S3/local drivers with presigned URLs, TUS resumable, and image transforms.', points: ['6 providers', 'Presigned + TUS', 'Image optimization', 'Edge cache + ETag'] },
    { icon: IconShield, title: 'Security', description: 'Shield WAF, rate limiting, security scoring, encryption at rest, and anomaly detection.', points: ['100/15m auth limit', 'Security score 0-100', 'AES-GCM encryption', 'Anomaly events'] },
    { icon: IconConsole, title: 'Console', description: 'Professional dashboard with 21 pages, SQL editor, policy preview, and platform seams.', points: ['21 dashboard pages', 'Policy live preview', '47 platform seams', 'Theme-aware design'] },
  ];
  return (
    <section className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-7xl">
        <SectionHeader eyebrow="Features" title="A complete BaaS, not a collection of services" subtitle="Auth, database, storage, and realtime — unified in one engine with consistent auth, policies, and observability." />
        <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => <FeatureCard key={f.title} feature={f} />)}
        </div>
      </div>
    </section>
  );
}
function FeatureCard({ feature }: { feature: { icon: React.ComponentType<{ className?: string }>; title: string; description: string; points: string[] } }) {
  const Icon = feature.icon;
  return (
    <div className="glass p-6">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: 'var(--accent-bg)', color: 'var(--accent-text)', border: '1px solid var(--accent-border)' }}><Icon className="h-6 w-6" /></div>
      <h3 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>{feature.title}</h3>
      <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{feature.description}</p>
      <ul className="mt-4 space-y-1.5">{feature.points.map((p) => <li key={p} className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-faint)' }}><IconCheck className="h-3 w-3" style={{ color: 'var(--accent-text)' } as React.CSSProperties} />{p}</li>)}</ul>
    </div>
  );
}

function Architecture() {
  return (
    <section className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-7xl">
        <SectionHeader eyebrow="Architecture" title="Engineered for scale, designed for DX" subtitle="A single engine image, Postgres + Redis, Caddy TLS — deploy anywhere, scale horizontally." />
        <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            { title: 'Engine', desc: 'Node.js + TypeScript, 4.6s cold start, isolated-vm sandbox for functions.' },
            { title: 'Database', desc: 'PostgreSQL 16 via Knex, 32 migrations, RLS policies as data, query governor.' },
            { title: 'Realtime', desc: 'ws 8.23.1 hub, LISTEN/NOTIFY CDC, durable replay + seq, Redis bridge.' },
            { title: 'Storage', desc: 'S3/R2/local, presigned + TUS + chunked, image transforms, edge cache.' },
          ].map((c) => (
            <div key={c.title} className="glass p-6"><h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>{c.title}</h3><p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{c.desc}</p></div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Pricing({ onSignUp }: { onSignUp: () => void }) {
  const [annual, setAnnual] = useState(false);
  const plans = [
    { name: 'Free', monthly: '$0', annual: '$0', billedYearly: null as string | null, period: '/mo', desc: 'For individuals and side projects.', features: ['1 project', '1 GB database', '1 GB storage', '10K realtime events/day', 'Community support'], annualPerks: [] as string[], cta: 'Start Free', highlight: false },
    { name: 'Starter', monthly: '$9', annual: '$9', billedYearly: '$108 /yr', period: '/mo', desc: 'For developers building personal apps.', features: ['3 projects', '5 GB database', '10 GB storage', '100K realtime events/day', 'Email support'], annualPerks: ['Billed yearly — one invoice'], cta: 'Choose Starter', highlight: false },
    { name: 'Pro', monthly: '$29', annual: '$29', billedYearly: '$348 /yr', period: '/mo', desc: 'For teams building production apps.', features: ['10 projects', '25 GB database', '50 GB storage', '500K realtime events/day', 'Email support', 'Custom domains', 'Priority queue'], annualPerks: ['Billed yearly — one invoice', 'Priority feature requests'], cta: 'Choose Pro', highlight: true },
    { name: 'Business', monthly: '$79', annual: '$79', billedYearly: '$948 /yr', period: '/mo', desc: 'For growing applications.', features: ['25 projects', '100 GB database', '200 GB storage', '2M realtime events/day', 'Priority support', 'Advanced analytics'], annualPerks: ['Billed yearly — one invoice', '90-day log retention'], cta: 'Choose Business', highlight: false },
    { name: 'Enterprise', monthly: '$199', annual: '$199', billedYearly: '$2,388 /yr', period: '/mo', desc: 'For high-traffic applications.', features: ['Unlimited projects', '500 GB database', '1 TB storage', '10M realtime events/day', 'Dedicated support', 'On-premise option'], annualPerks: ['Billed yearly — one invoice', 'Dedicated onboarding'], cta: 'Contact Sales', highlight: false },
  ];
  return (
    <section id="pricing" className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-7xl">
        <SectionHeader eyebrow="Pricing" title="Simple, transparent pricing" subtitle="Start free, upgrade when you need more. No hidden fees." />
        <div className="mt-8 flex flex-col items-center gap-2">
          <div className="flex items-center justify-center gap-4">
            <span className="text-sm font-medium" style={{ color: !annual ? 'var(--text-primary)' : 'var(--text-muted)' }}>Monthly</span>
            <button onClick={() => setAnnual(!annual)} className="relative h-7 w-14 rounded-full transition-colors" style={{ background: 'var(--stroke)' }} role="switch" aria-checked={annual}><span className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-gradient-to-br from-[var(--focus)] to-sky-400 transition-all duration-300 ${annual ? '!left-8' : ''}`} /></button>
            <span className="text-sm font-medium" style={{ color: annual ? 'var(--text-primary)' : 'var(--text-muted)' }}>Annual</span>
            <span className="rounded-full border px-2.5 py-1 text-xs font-medium" style={{ background: 'var(--glass-bg)', borderColor: 'var(--glass-border)', color: 'var(--text-muted)' }}>One invoice · same rate</span>
          </div>
          <p className="text-center text-xs" style={{ color: 'var(--text-faint)' }}>Annual = 12× monthly, paid upfront. No hidden markups — infra runs every month.</p>
        </div>
        <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {plans.map((plan) => (
            <div key={plan.name} className={`glass relative flex flex-col p-6 transition-all duration-300 ${plan.highlight ? 'shadow-lg' : ''}`} style={plan.highlight ? { borderColor: 'var(--accent-border)', boxShadow: '0 0 32px color-mix(in srgb, var(--focus) 12%, transparent)' } : undefined}>
              {plan.highlight && <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-semibold text-white" style={{ background: 'var(--spectrum-soft)' }}>Most Popular</div>}
              <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{plan.name}</h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{plan.desc}</p>
              <div className="mt-5 flex flex-col gap-1">
                <div className="flex items-baseline gap-1"><span className="text-gradient text-3xl font-bold">{annual ? plan.annual : plan.monthly}</span><span className="text-sm" style={{ color: 'var(--text-faint)' }}>{plan.period}</span></div>
                {annual && plan.billedYearly && <span className="text-xs" style={{ color: 'var(--text-faint)' }}>Billed {plan.billedYearly} yearly</span>}
                {annual && plan.annualPerks.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{plan.annualPerks.map((perk) => <span key={perk} className="rounded-full border px-2 py-0.5 text-[10px] font-medium" style={{ background: 'var(--accent-bg)', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' }}>+ {perk}</span>)}</div>}
              </div>
              <ul className="mt-5 flex-1 space-y-2.5">{plan.features.map((f) => <li key={f} className="flex items-start gap-2 text-xs" style={{ color: 'var(--text-muted)' }}><IconCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" style={{ color: 'var(--success)' } as React.CSSProperties} />{f}</li>)}</ul>
              <button onClick={onSignUp} className={`mt-6 w-full ${plan.highlight ? 'btn-kinetic' : 'btn-glass'} !py-3 text-sm`}>{plan.cta}</button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Documentation() {
  return (
    <section className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-5xl">
        <SectionHeader eyebrow="Docs" title="Documentation" subtitle="Everything you need to build with Vortex — from quickstart to API reference." />
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            { title: 'Quickstart', desc: 'Get started in 5 minutes — clone, docker compose up, create your first project.', href: '#/docs' },
            { title: 'API Reference', desc: 'Auth, database, storage, realtime — every endpoint with examples.', href: '#/docs' },
            { title: 'SDKs', desc: 'TypeScript, Dart, Go, Python, Rust — 16 language SDKs + CLI.', href: '#/docs' },
            { title: 'Self-Host', desc: 'Docker + Caddy TLS — deploy on any VPS with one command.', href: '#/docs' },
          ].map((c) => (
            <a key={c.title} href={c.href} className="glass p-6 transition hover:shadow-md block"><h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>{c.title}</h3><p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{c.desc}</p></a>
          ))}
        </div>
      </div>
    </section>
  );
}

function Legal() {
  return (
    <section className="relative z-10 py-24 px-6">
      <div className="mx-auto max-w-3xl">
        <SectionHeader eyebrow="Legal" title="Privacy & Terms" subtitle="Proprietary — licensed via commercial and enterprise terms." />
        <div className="mt-12 space-y-6">
          <LegalCard title="Privacy Policy" content={<p>We collect minimal data — email, project metadata — stored in Postgres. No third-party analytics. Self-hosted deployments collect no data at N.O Group.</p>} />
          <LegalCard title="Terms of Service" content={<p>Commercial license required for production use since 2026-12-08. Non-commercial evaluation allowed for 30 days. Contact enterprise@vortex.io for licensing.</p>} />
          <LegalCard title="Proprietary Notice" content={<p>Closed source © N.O Group since 2026-12-08 (ac62a58). No MIT license. Licensed to approved deployers only.</p>} />
        </div>
      </div>
    </section>
  );
}
function LegalCard({ title, content }: { title: string; content: React.ReactNode }) {
  return <div className="glass p-6"><h3 className="font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h3><div className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>{content}</div></div>;
}
function NotFound() {
  return <section className="relative z-10 py-24 px-6 text-center"><h2 className="text-3xl font-bold" style={{ color: 'var(--text-primary)' }}>Page not found</h2><p className="mt-4 text-sm" style={{ color: 'var(--text-muted)' }}>This page doesn't exist. Try Home or Docs.</p></section>;
}

function Footer({ onNavigate, onSignIn, onSignUp }: { onNavigate: (page: Page) => void; onSignIn: () => void; onSignUp: () => void }) {
  return (
    <footer className="relative z-10 border-t px-6 py-16" style={{ borderColor: 'var(--stroke)', background: 'var(--canvas-soft)' }}>
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-2"><VortexLogo className="h-8 w-8" /><span className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Vortex</span></div>
            <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>The proprietary BaaS by N.O Group — auth, databases, storage, realtime in one console.</p>
          </div>
          <FooterLinks title="Product" links={[
            { label: 'Features', action: () => onNavigate('features') },
            { label: 'Architecture', action: () => onNavigate('architecture') },
            { label: 'Pricing', action: () => onNavigate('pricing') },
            { label: 'Docs', action: () => onNavigate('docs') },
          ]} />
          <FooterLinks title="Support" links={[
            { label: 'Docs', action: () => onNavigate('docs') },
            { label: 'Legal', action: () => onNavigate('legal') },
            { label: 'Contact', action: () => window.location.href = 'mailto:support@vortex.io' },
          ]} />
          <FooterLinks title="Account" links={[
            { label: 'Sign In', action: onSignIn },
            { label: 'Get Started', action: onSignUp },
          ]} />
        </div>
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t pt-8 text-sm sm:flex-row" style={{ borderColor: 'var(--stroke)' }}>
          <div style={{ color: 'var(--text-faint)' }}>© {new Date().getFullYear()} N.O Group. All rights reserved.</div>
          <div style={{ color: 'var(--text-faint)' }}>Proprietary · Licensed deployers only</div>
        </div>
      </div>
    </footer>
  );
}
function FooterLinks({ title, links }: { title: string; links: { label: string; action: () => void }[] }) {
  return <div><h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h4><ul className="mt-3 space-y-2">{links.map((l) => <li key={l.label}><button onClick={l.action} className="text-sm transition hover:opacity-80" style={{ color: 'var(--text-muted)' }}>{l.label}</button></li>)}</ul></div>;
}
function SectionHeader({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  return <div className="mx-auto max-w-2xl text-center"><span className="text-gradient text-xs font-semibold uppercase tracking-widest">{eyebrow}</span><h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl" style={{ color: 'var(--text-primary)' }}>{title}</h2><p className="mx-auto mt-4 max-w-xl text-base leading-relaxed" style={{ color: 'var(--text-muted)' }}>{subtitle}</p></div>;
}
