import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ExternalLink,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import ContactForm from './components/ContactForm';
import LegalModal from './components/LegalModal';
import AdminConsole from './components/AdminConsole';
import { CasesExplorer, ServicesExplorer } from './components/CatalogExplorer';
import { withViewTransition } from './lib/viewTransition';
import {
  CERTIFICATIONS,
  FAQS,
  NAV_LINKS,
  PRICING_TIERS,
  PROCESS_STEPS,
  SITE,
  STATS,
  TECH_STACK,
} from './data/siteData';

const VIEWS = [
  { id: 'overview', label: 'Overview' },
  { id: 'capabilities', label: 'Capabilities Explorer' },
  { id: 'admin', label: 'Team Portal' },
];

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return document.documentElement.getAttribute('data-theme') || 'dark';
    } catch {
      return 'dark';
    }
  });
  const [activeView, setActiveView] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [legalModal, setLegalModal] = useState(null);
  const [showPrompt, setShowPrompt] = useState(true);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem('bita_theme', theme);
    } catch {
      // ignore storage restrictions
    }
  }, [theme]);

  const toggleTheme = () => {
    withViewTransition(() => {
      setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    });
  };

  const switchView = (viewId, targetHash) => {
    setMobileOpen(false);
    const focusHeading = () => {
      const headingId =
        viewId === 'admin'
          ? 'admin-console-heading'
          : viewId === 'capabilities'
            ? 'explorer-services-heading'
            : 'hero-headline';
      if (targetHash && viewId === 'overview') {
        const el = document.querySelector(targetHash);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
          return;
        }
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
      document.getElementById(headingId)?.focus({ preventScroll: true });
    };

    if (viewId === activeView) {
      focusHeading();
      return;
    }

    withViewTransition(() => {
      setActiveView(viewId);
    }, focusHeading);
  };

  const handleSectionLink = (e, href) => {
    if (activeView !== 'overview') {
      e.preventDefault();
      switchView('overview', href);
    } else {
      setMobileOpen(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Sticky Single-Row Header (stable height prevents CLS) */}
      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{
          background: 'var(--nav-bg)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="container-site flex h-16 md:h-20 items-center justify-between gap-3">
          <a
            href="#hero"
            onClick={(e) => {
              e.preventDefault();
              switchView('overview');
            }}
            className="flex items-center gap-2.5 shrink-0 min-w-0"
            aria-label={`${SITE.brand} — Home`}
          >
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl overflow-hidden"
              style={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-medium)' }}
            >
              <img
                src="/logo.webp"
                alt=""
                width={36}
                height={36}
                fetchPriority="high"
                decoding="async"
                className="h-9 w-9 object-contain"
              />
            </div>
            <span className="font-extrabold tracking-tight text-sm sm:text-base whitespace-nowrap truncate">
              {SITE.brand}
            </span>
          </a>

          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleSectionLink(e, link.href)}
                className="text-sm font-medium transition-colors hover:text-[var(--accent-cyan)] whitespace-nowrap"
                style={{ color: 'var(--text-secondary)' }}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="theme-toggle-btn"
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="flex h-10 w-10 items-center justify-center rounded-full border transition-colors hover:border-[var(--accent-cyan)] hover:text-[var(--accent-cyan)]"
              style={{
                background: 'var(--bg-elevated)',
                borderColor: 'var(--border-medium)',
                color: 'var(--text-secondary)',
              }}
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <a
              href={SITE.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary hidden sm:inline-flex py-2 px-4 text-sm min-h-[40px]"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Book 30-Min Review
            </a>

            <button
              type="button"
              aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="flex lg:hidden h-10 w-10 items-center justify-center rounded-lg border"
              style={{ borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
            >
              {mobileOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="lg:hidden border-t px-4 py-4 space-y-2"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleSectionLink(e, link.href)}
                className="flex min-h-[44px] items-center text-sm font-medium rounded-lg px-2 hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-primary)' }}
              >
                {link.label}
              </a>
            ))}
            <div className="pt-2 border-t flex flex-wrap gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
              {VIEWS.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => switchView(view.id)}
                  className="inline-flex min-h-[40px] items-center rounded-lg border px-3 text-xs font-semibold"
                  style={
                    activeView === view.id
                      ? {
                          background: 'var(--accent-cyan)',
                          color: 'var(--text-on-accent)',
                          borderColor: 'transparent',
                        }
                      : {
                          background: 'var(--bg-card)',
                          color: 'var(--text-secondary)',
                          borderColor: 'var(--border-medium)',
                        }
                  }
                >
                  {view.label}
                </button>
              ))}
            </div>
            <a
              href={SITE.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary w-full mt-2"
            >
              <Calendar className="h-4 w-4" aria-hidden="true" />
              Book 30-Min Review
            </a>
          </nav>
        )}
      </header>

      {/* Workspace view switcher (smooth View Transitions) */}
      <div
        className="border-b"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="container-site flex items-center gap-1.5 overflow-x-auto py-2">
          <div role="tablist" aria-label="Workspace views" className="flex items-center gap-1.5 min-w-0">
            {VIEWS.map((view) => {
              const isActive = activeView === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => switchView(view.id)}
                  className="inline-flex min-h-[36px] shrink-0 items-center rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors"
                  style={
                    isActive
                      ? {
                          background: 'var(--accent-cyan-dim)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--accent-cyan)',
                        }
                      : {
                          background: 'transparent',
                          borderColor: 'transparent',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {view.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 outline-none">
        {activeView === 'capabilities' ? (
          <section className="section-padding">
            <div className="container-site space-y-16">
              <ServicesExplorer
                pageSize={6}
                headingId="explorer-services-heading"
                compactHeading
              />
              <div className="border-t pt-12" style={{ borderColor: 'var(--border-subtle)' }}>
                <CasesExplorer pageSize={3} headingId="explorer-cases-heading" />
              </div>
            </div>
          </section>
        ) : activeView === 'admin' ? (
          <AdminConsole onBack={() => switchView('overview')} />
        ) : (
          <>
            {/* Hero — single full H1 wrapping full headline, outcome-driven copy, real scheduler CTA */}
            <section
              id="hero"
              className="relative overflow-hidden border-b section-padding"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div aria-hidden="true" className="orb -top-24 -left-24 h-80 w-80 bg-cyan-500/20" />
              <div aria-hidden="true" className="orb top-16 right-0 h-96 w-96 bg-purple-600/20" />

              <div className="container-site relative z-10 max-w-4xl">
                <div className="section-badge mb-6">Senior Azure Data &amp; AI Delivery</div>

                <h1
                  id="hero-headline"
                  tabIndex={-1}
                  className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08] mb-6 outline-none"
                >
                  Ship Production{' '}
                  <span className="text-grad">Microsoft Fabric Lakehouses &amp; AI Pipelines</span>{' '}
                  in Fixed-Scope Sprints.
                </h1>

                <p
                  className="text-lg sm:text-xl max-w-2xl mb-8 leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Senior-only Azure, Fabric, Databricks, and dbt engineers. Zero junior handoffs. We cut reporting lag from
                  hours to minutes and hand over clean, governed code inside your tenant.
                </p>

                <div className="flex flex-wrap items-center gap-3 mb-10">
                  <a
                    href={SITE.bookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary"
                  >
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    Book 30-Min Architecture Review
                  </a>
                  <button
                    type="button"
                    onClick={() => switchView('capabilities')}
                    className="btn-outline"
                  >
                    Explore Capabilities
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
                    50+ Enterprise Engagements
                  </span>
                  <span>100% Client IP Ownership</span>
                  <span>US · UK · EU Time-Zone Overlap</span>
                </div>
              </div>
            </section>

            {/* Stats — real final values rendered immediately (no 0 flash) */}
            <section
              id="stats"
              aria-label="Key delivery metrics"
              className="border-b py-12"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
                {STATS.map((stat) => (
                  <div
                    key={stat.label}
                    className="pt-4 border-t-2 min-w-0"
                    style={{ borderColor: 'var(--border-strong)' }}
                  >
                    <div className="text-3xl sm:text-4xl font-extrabold text-grad-stats tabular-nums">
                      {stat.value}
                    </div>
                    <div className="mt-1 text-sm font-bold">{stat.label}</div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {stat.sub}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Tech Stack Strip (optimized WebP + small true SVGs) */}
            <section
              aria-label="Core technology stack"
              className="border-b py-8"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
                {TECH_STACK.map((tech) => (
                  <div
                    key={tech.name}
                    className="flex items-center gap-2.5 text-sm font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <img
                      src={tech.icon}
                      alt=""
                      width={24}
                      height={24}
                      loading="lazy"
                      decoding="async"
                      className="h-6 w-6 object-contain"
                    />
                    <span>{tech.name}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* Capabilities Explorer (debounced search + category filter + pagination + skeletons) */}
            <section
              id="services"
              aria-labelledby="services-heading"
              className="section-padding border-b"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site">
                <ServicesExplorer pageSize={6} headingId="services-heading" />
              </div>
            </section>

            {/* Certifications (optimized WebP badges + official verification links) */}
            <section
              id="certified-teams"
              aria-labelledby="certs-heading"
              className="section-padding border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site">
                <div className="max-w-2xl mb-12 space-y-3">
                  <div className="section-badge">Verified Credentials</div>
                  <h2 id="certs-heading" className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    Official Cloud Certifications
                  </h2>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Every card links straight to the vendor’s official certification page. AZ-900 is labeled transparently as a team baseline.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {CERTIFICATIONS.map((cert) => (
                    <article key={cert.id} className="master-card p-6 flex flex-col gap-4">
                      <div className="flex items-start gap-4">
                        <img
                          src={cert.badge}
                          alt={`${cert.title} badge`}
                          width={64}
                          height={64}
                          loading="lazy"
                          decoding="async"
                          className="h-16 w-16 shrink-0 object-contain rounded-lg"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span
                              className="font-mono text-xs font-bold"
                              style={{ color: 'var(--accent-cyan)' }}
                            >
                              {cert.code}
                            </span>
                            <span
                              className="text-[11px] px-2 py-0.5 rounded border"
                              style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}
                            >
                              {cert.tier}
                            </span>
                          </div>
                          <h3 className="text-base font-bold leading-snug">{cert.title}</h3>
                          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            {cert.issuer}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm flex-1" style={{ color: 'var(--text-secondary)' }}>
                        {cert.desc}
                      </p>
                      <a
                        href={cert.verifyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-semibold hover:underline"
                        style={{ color: 'var(--accent-cyan)' }}
                      >
                        Verify on official site
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* Process */}
            <section
              id="process"
              aria-labelledby="process-heading"
              className="section-padding border-b"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site">
                <div className="max-w-2xl mb-12 space-y-3">
                  <div className="section-badge">Execution Model</div>
                  <h2 id="process-heading" className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    From Audit to Production in Weeks
                  </h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {PROCESS_STEPS.map((s) => (
                    <article key={s.step} className="master-card p-6">
                      <div className="flex items-center justify-between mb-4">
                        <span
                          className="font-mono text-2xl font-extrabold tabular-nums"
                          style={{ color: 'var(--accent-cyan)' }}
                        >
                          {s.step}
                        </span>
                        <span className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                          {s.duration}
                        </span>
                      </div>
                      <h3 className="text-lg font-bold mb-2">{s.title}</h3>
                      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                        {s.desc}
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* Case Results Explorer (debounced search + pagination + skeletons) */}
            <section
              id="results"
              aria-labelledby="results-heading"
              className="section-padding border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site">
                <CasesExplorer pageSize={3} headingId="results-heading" />
              </div>
            </section>

            {/* Pricing */}
            <section
              id="pricing"
              aria-labelledby="pricing-heading"
              className="section-padding border-b"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site">
                <div className="max-w-3xl mb-12 space-y-3">
                  <div className="section-badge">Engagement Models</div>
                  <h2 id="pricing-heading" className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    Transparent Scoping, Zero Surprise Billing
                  </h2>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Start with a free 30-minute architecture review to pick the right tier before committing budget.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {PRICING_TIERS.map((tier) => (
                    <article
                      key={tier.name}
                      className="master-card p-6 sm:p-7 flex flex-col"
                      style={tier.highlighted ? { borderColor: 'var(--border-strong)' } : undefined}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <h3 className="text-lg font-bold">{tier.name}</h3>
                        {tier.badge && (
                          <span
                            className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded shrink-0"
                            style={{ background: 'var(--accent-cyan-dim)', color: 'var(--accent-cyan)' }}
                          >
                            {tier.badge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2 mb-3">
                        <span className="text-4xl font-extrabold tabular-nums">{tier.price}</span>
                        <span className="text-sm" style={{ color: 'var(--text-muted)' }}>
                          {tier.period}
                        </span>
                      </div>
                      <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
                        {tier.summary}
                      </p>
                      <ul className="space-y-2.5 text-sm mb-8 flex-1" style={{ color: 'var(--text-secondary)' }}>
                        {tier.features.map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check
                              className="h-4 w-4 shrink-0 mt-1"
                              style={{ color: 'var(--accent-cyan)' }}
                              aria-hidden="true"
                            />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                      <a
                        href={SITE.bookingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={tier.highlighted ? 'btn-primary w-full' : 'btn-outline w-full'}
                      >
                        {tier.cta}
                      </a>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* Compliance Clarity & Careers */}
            <section
              id="about"
              aria-labelledby="about-heading"
              className="section-padding border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="master-card p-6 sm:p-7 space-y-3">
                  <div className="section-badge">Security &amp; Governance</div>
                  <h2 id="about-heading" className="text-2xl font-extrabold">
                    Aligned Controls, Client-Owned Tenants
                  </h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    We deploy inside your Azure subscription using RBAC, Private Link, encryption at rest/in transit, and row-level security
                    aligned with SOC 2, HIPAA, GDPR, and ISO 27001 controls. Formal audits remain under your compliance program — we never
                    misrepresent “aligned” as certified.
                  </p>
                </div>

                <div className="master-card p-6 sm:p-7 space-y-3">
                  <div className="section-badge">Careers</div>
                  <h3 className="text-2xl font-extrabold">Join Our Senior Bench</h3>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    We work with experienced Microsoft Fabric, Databricks, and dbt engineers. If you ship clean production pipelines, send your resume directly.
                  </p>
                  <div className="pt-2">
                    <a
                      href={`mailto:${SITE.email}?subject=Engineering%20Application`}
                      className="btn-outline text-sm"
                    >
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      Send Your Resume
                    </a>
                  </div>
                </div>
              </div>
            </section>

            {/* FAQ */}
            <section
              id="faq"
              aria-labelledby="faq-heading"
              className="section-padding border-b"
              style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="container-site grid grid-cols-1 lg:grid-cols-5 gap-10 lg:gap-12">
                <div className="lg:col-span-2 space-y-3">
                  <div className="section-badge">FAQ</div>
                  <h2 id="faq-heading" className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    Questions we hear most
                  </h2>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Straight answers on ownership, staffing, compliance, and speed.
                  </p>
                </div>

                <div className="lg:col-span-3 space-y-3 min-w-0">
                  {FAQS.map((item, idx) => {
                    const isOpen = openFaq === idx;
                    return (
                      <div key={item.q} className="master-card overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                          className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 sm:px-6 py-4 text-left font-bold text-sm sm:text-base"
                        >
                          <span>{item.q}</span>
                          <ChevronDown
                            className={`h-5 w-5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        <div className={`faq-accordion-body ${isOpen ? 'open' : ''}`}>
                          <div
                            className="faq-accordion-inner px-5 sm:px-6 pb-4 text-sm leading-relaxed"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.a}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Contact */}
            <section id="contact" aria-labelledby="contact-heading" className="section-padding">
              <div className="container-site grid grid-cols-1 lg:grid-cols-5 gap-10 items-start">
                <div className="lg:col-span-2 space-y-5">
                  <div className="section-badge">Start a Sprint</div>
                  <h2 id="contact-heading" className="text-3xl sm:text-4xl font-extrabold tracking-tight">
                    Book a 30-Minute Architecture Review
                  </h2>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    Pick a calendar slot directly — or send a structured brief using the form. WhatsApp is available as a secondary quick line.
                  </p>

                  <div className="space-y-3 pt-2">
                    <a
                      href={SITE.bookingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary w-full sm:w-auto"
                    >
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                      Schedule on Calendar
                    </a>

                    <div className="flex flex-col gap-2 text-sm pt-2" style={{ color: 'var(--text-secondary)' }}>
                      <a
                        href={`mailto:${SITE.email}`}
                        className="inline-flex min-h-[36px] items-center gap-2 hover:underline break-all"
                      >
                        <Mail className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
                        {SITE.email}
                      </a>
                      <a
                        href={`https://wa.me/${SITE.phoneE164}?text=${encodeURIComponent('Hi BITA Cloud, I would like to discuss a data engineering project.')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-2 hover:underline"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" style={{ color: '#25d366' }} aria-hidden="true" />
                        WhatsApp: {SITE.phoneDisplay}
                      </a>
                      <p className="text-xs pt-1" style={{ color: 'var(--text-muted)' }}>
                        {SITE.location}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-3 min-w-0">
                  <ContactForm />
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Footer — real legal modals, Team Portal link, dynamic copyright year */}
      <footer
        className="border-t py-10"
        style={{ background: 'var(--bg-secondary)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="container-site flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div style={{ color: 'var(--text-muted)' }}>
            © {SITE.copyrightYear} {SITE.brand}. All rights reserved.
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="min-h-[36px] hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="min-h-[36px] hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              Terms of Engagement
            </button>
            <button
              type="button"
              onClick={() => switchView('admin')}
              className="min-h-[36px] font-semibold hover:underline"
              style={{ color: 'var(--accent-cyan)' }}
            >
              Team Portal
            </button>
            <a
              href={`mailto:${SITE.email}`}
              className="min-h-[36px] inline-flex items-center hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              {SITE.email}
            </a>
          </div>
        </div>
      </footer>

      {/* Floating Consultation Prompt — dismiss target >= 32x32px (WCAG 2.2 AA) */}
      {showPrompt && activeView === 'overview' && (
        <aside
          aria-label="Quick consultation prompt"
          className="fixed bottom-4 right-4 z-30 flex items-center gap-3 rounded-xl border px-4 py-3 shadow-xl max-w-[calc(100vw-2rem)] sm:max-w-xs"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="text-xs leading-snug">
            <div className="font-bold">Need a Fabric audit?</div>
            <a
              href={SITE.bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold"
              style={{ color: 'var(--accent-cyan)' }}
            >
              Book a 30-min call
            </a>
          </div>
          <button
            type="button"
            onClick={() => setShowPrompt(false)}
            aria-label="Dismiss consultation prompt"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors hover:border-[var(--accent-cyan)]"
            style={{ borderColor: 'var(--border-medium)', color: 'var(--text-primary)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </aside>
      )}

      <LegalModal type={legalModal} onClose={() => setLegalModal(null)} />
    </div>
  );
}
