import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Check, Search, X } from 'lucide-react';
import { useDebounce } from '../hooks/useDebounce';
import { fetchCases, fetchServices } from '../lib/apiClient';
import { withViewTransition } from '../lib/viewTransition';
import { SERVICE_CATEGORIES } from '../data/siteData';
import { CaseSkeletonCard, ServiceSkeletonCard } from './SkeletonCard';
import EmptyState from './EmptyState';
import Pagination from './Pagination';

function SourcePill({ source, cacheStatus }) {
  if (!source) return null;
  const isLive = source === 'api';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider shrink-0"
      style={{
        borderColor: isLive ? 'var(--border-strong)' : 'var(--border-medium)',
        background: isLive ? 'var(--accent-cyan-dim)' : 'var(--bg-elevated)',
        color: isLive ? 'var(--accent-cyan)' : 'var(--text-muted)',
      }}
      title={isLive ? 'Loaded from live API' : 'API unreachable — showing local seed data'}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: isLive ? 'var(--accent-green)' : 'var(--text-muted)' }}
        aria-hidden="true"
      />
      {isLive ? (cacheStatus ? `API · ${cacheStatus}` : 'Live API') : 'Local Seed'}
    </span>
  );
}

export function ServicesExplorer({ pageSize = 6, headingId = 'services-heading', compactHeading = false }) {
  const searchId = useId();
  const statusRef = useRef('');
  const [liveMsg, setLiveMsg] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({
    items: [],
    page: 1,
    limit: pageSize,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false,
    source: null,
    cacheStatus: null,
  });

  const debouncedQuery = useDebounce(query, 300);

  const announce = useCallback((msg) => {
    const next = msg === statusRef.current ? `${msg}\u00A0` : msg;
    statusRef.current = next;
    setLiveMsg(next);
  }, []);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    announce('Loading capabilities...');
    try {
      const result = await fetchServices({
        q: debouncedQuery,
        category,
        page,
        limit: pageSize,
        signal,
      });
      withViewTransition(() => {
        setData(result);
        setLoading(false);
      });
      announce(`${result.total} capabilities loaded.`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Could not load capabilities.');
      setLoading(false);
      announce('Failed to load capabilities.');
    }
  }, [debouncedQuery, category, page, pageSize, announce]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleCategoryChange = (nextCategory) => {
    if (nextCategory === category) return;
    withViewTransition(() => {
      setCategory(nextCategory);
      setPage(1);
    });
  };

  const handlePageChange = (nextPage) => {
    withViewTransition(() => {
      setPage(nextPage);
    });
  };

  const handleReset = () => {
    withViewTransition(() => {
      setQuery('');
      setCategory('All');
      setPage(1);
    });
  };

  const hasFilters = query.trim() !== '' || category !== 'All';

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="section-badge">Capabilities &amp; Stack</div>
            <SourcePill source={data.source} cacheStatus={data.cacheStatus} />
          </div>
          {compactHeading ? (
            <h1 id={headingId} tabIndex={-1} className="text-3xl sm:text-4xl font-extrabold tracking-tight outline-none">
              Capabilities &amp; Architecture Explorer
            </h1>
          ) : (
            <h2 id={headingId} className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              Enterprise Azure Data &amp; AI Platform
            </h2>
          )}
          <p style={{ color: 'var(--text-secondary)' }}>
            Search across Fabric lakehouses, automated pipelines, dbt layers, Power BI, and applied AI — built inside your own subscription.
          </p>
        </div>

        {/* Debounced search box (300ms) */}
        <div className="w-full lg:w-80 min-w-0">
          <label htmlFor={searchId} className="sr-only">
            Search capabilities
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search Fabric, dbt, RAG…"
              className="form-input pl-9 pr-9"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category filter pills */}
      <div
        role="group"
        aria-label="Filter capabilities by category"
        className="flex flex-wrap items-center gap-2"
      >
        {SERVICE_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => handleCategoryChange(cat)}
              aria-pressed={active}
              className="inline-flex min-h-[40px] items-center rounded-lg border px-3.5 text-xs sm:text-sm font-semibold transition-colors"
              style={
                active
                  ? {
                      background: 'var(--accent-cyan)',
                      color: 'var(--text-on-accent)',
                      borderColor: 'transparent',
                    }
                  : {
                      background: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                      borderColor: 'var(--border-medium)',
                    }
              }
            >
              {cat}
            </button>
          );
        })}
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {liveMsg}
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <p className="font-semibold">Unable to load capabilities</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Reserved min-height container prevents layout jumps during loading / filtering */}
      <div
        className="min-h-[272px]"
        aria-busy={loading}
      >
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: Math.min(pageSize, 6) }).map((_, idx) => (
              <ServiceSkeletonCard key={idx} />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            title="No capabilities match your filters"
            description={
              hasFilters
                ? `Nothing matched "${query.trim() || category}". Reset filters to browse all engineering capabilities.`
                : 'No capabilities are currently available.'
            }
            actionLabel="Reset filters"
            onAction={hasFilters ? handleReset : undefined}
            minHeightClass="min-h-[272px]"
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {data.items.map((svc) => (
              <article key={svc.id} id={svc.id} className="master-card p-6 flex flex-col min-h-[272px]">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="font-mono text-xs uppercase tracking-widest" style={{ color: 'var(--accent-cyan)' }}>
                    {svc.badge}
                  </span>
                  {svc.category && (
                    <span
                      className="text-[11px] font-mono px-2 py-0.5 rounded border shrink-0"
                      style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}
                    >
                      {svc.category}
                    </span>
                  )}
                </div>
                <h3 className="text-xl font-bold mb-2">{svc.title}</h3>
                <p className="text-sm mb-5 flex-1" style={{ color: 'var(--text-secondary)' }}>
                  {svc.summary}
                </p>
                <ul className="space-y-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {svc.deliverables.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}
      </div>

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        total={data.total}
        limit={data.limit}
        hasNext={data.hasNext}
        hasPrev={data.hasPrev}
        onPageChange={handlePageChange}
        itemLabel="capabilities"
        disabled={loading}
      />
    </div>
  );
}

export function CasesExplorer({ pageSize = 3, headingId = 'results-heading' }) {
  const searchId = useId();
  const statusRef = useRef('');
  const [liveMsg, setLiveMsg] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({
    items: [],
    page: 1,
    limit: pageSize,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false,
    source: null,
    cacheStatus: null,
  });

  const debouncedQuery = useDebounce(query, 300);

  const announce = useCallback((msg) => {
    const next = msg === statusRef.current ? `${msg}\u00A0` : msg;
    statusRef.current = next;
    setLiveMsg(next);
  }, []);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    announce('Loading case results...');
    try {
      const result = await fetchCases({
        q: debouncedQuery,
        page,
        limit: pageSize,
        signal,
      });
      withViewTransition(() => {
        setData(result);
        setLoading(false);
      });
      announce(`${result.total} case results loaded.`);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setError(err?.message || 'Could not load case results.');
      setLoading(false);
      announce('Failed to load case results.');
    }
  }, [debouncedQuery, page, pageSize, announce]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleReset = () => {
    withViewTransition(() => {
      setQuery('');
      setPage(1);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="section-badge">Delivery Results</div>
            <SourcePill source={data.source} cacheStatus={data.cacheStatus} />
          </div>
          <h2 id={headingId} className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Concrete Before &amp; After Outcomes
          </h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Client names anonymized under NDA — full architectural walkthroughs shared live on discovery calls.
          </p>
        </div>

        <div className="w-full lg:w-80 min-w-0">
          <label htmlFor={searchId} className="sr-only">
            Search case results
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search industry or stack…"
              className="form-input pl-9 pr-9"
              autoComplete="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                aria-label="Clear case search"
                className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {liveMsg}
      </p>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <p className="font-semibold">Unable to load case results</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div className="min-h-[264px]" aria-busy={loading}>
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {Array.from({ length: Math.min(pageSize, 3) }).map((_, idx) => (
              <CaseSkeletonCard key={idx} />
            ))}
          </div>
        ) : data.items.length === 0 ? (
          <EmptyState
            title="No case results match your search"
            description={
              query.trim()
                ? `No outcomes matched "${query.trim()}". Reset filters to view all delivery results.`
                : 'No case results are currently available.'
            }
            actionLabel="Reset filters"
            onAction={query.trim() ? handleReset : undefined}
            minHeightClass="min-h-[264px]"
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {data.items.map((item) => (
              <article key={item.id || item.industry} className="master-card p-6 flex flex-col gap-4 min-h-[264px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {item.industry}
                  </span>
                  <span
                    className="font-mono text-xs font-bold px-2.5 py-1 rounded shrink-0"
                    style={{ background: 'var(--accent-cyan-dim)', color: 'var(--accent-cyan)' }}
                  >
                    {item.metric}
                  </span>
                </div>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Problem:</strong> {item.problem}
                </p>
                <p className="text-sm flex-1" style={{ color: 'var(--text-secondary)' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Outcome:</strong> {item.outcome}
                </p>
                <div
                  className="flex flex-wrap gap-2 pt-3 border-t"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {item.stack.map((tech) => (
                    <span
                      key={tech}
                      className="font-mono text-[11px] px-2 py-0.5 rounded border"
                      style={{ borderColor: 'var(--border-medium)', color: 'var(--text-muted)' }}
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        total={data.total}
        limit={data.limit}
        hasNext={data.hasNext}
        hasPrev={data.hasPrev}
        onPageChange={(nextPage) => withViewTransition(() => setPage(nextPage))}
        itemLabel="case results"
        disabled={loading}
      />
    </div>
  );
}
