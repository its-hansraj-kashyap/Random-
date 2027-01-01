import { useCallback, useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Inbox,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteInquiry,
  fetchCurrentUser,
  fetchInquiries,
  flushCache,
  login,
  logout,
  updateInquiryStatus,
} from '../lib/apiClient';
import { useDebounce } from '../hooks/useDebounce';
import { withViewTransition } from '../lib/viewTransition';
import { InquirySkeletonRow } from './SkeletonCard';
import EmptyState from './EmptyState';
import Pagination from './Pagination';

const STATUS_OPTIONS = ['new', 'reviewing', 'scheduled', 'closed'];
const STATUS_FILTER_OPTIONS = ['all', ...STATUS_OPTIONS];

const STATUS_STYLES = {
  new: { color: '#00e5ff', border: '#00e5ff55', bg: '#00e5ff14' },
  reviewing: { color: '#f59e0b', border: '#f59e0b55', bg: '#f59e0b14' },
  scheduled: { color: '#10b981', border: '#10b98155', bg: '#10b98114' },
  closed: { color: '#94a3b8', border: '#94a3b844', bg: '#94a3b814' },
};

export default function AdminConsole({ onBack }) {
  const emailId = useId();
  const passwordId = useId();
  const searchId = useId();

  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const [statusFilter, setStatusFilter] = useState('all');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 300);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [banner, setBanner] = useState(null); // { type: 'error' | 'success', message }
  const [pendingIds, setPendingIds] = useState({});
  const [flushing, setFlushing] = useState(false);
  const [data, setData] = useState({
    items: [],
    page: 1,
    limit: pageSize,
    total: 0,
    totalPages: 0,
    hasNext: false,
    hasPrev: false,
  });

  // Check active HttpOnly cookie session on mount
  useEffect(() => {
    const controller = new AbortController();
    fetchCurrentUser({ signal: controller.signal })
      .then((currentUser) => {
        setUser(currentUser);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
    return () => controller.abort();
  }, []);

  const loadInquiries = useCallback(async (signal) => {
    if (!user) return;
    setLoading(true);
    setListError('');
    try {
      const result = await fetchInquiries({
        status: statusFilter,
        q: debouncedQuery,
        page,
        limit: pageSize,
        signal,
      });
      withViewTransition(() => {
        setData(result);
        setLoading(false);
      });
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setLoading(false);
      if (err?.status === 401) {
        setUser(null);
        setAuthError('Your session expired. Sign in again to continue.');
      } else {
        setListError(err?.message || 'Failed to load inquiries.');
      }
    }
  }, [user, statusFilter, debouncedQuery, page]);

  useEffect(() => {
    if (!user) return undefined;
    const controller = new AbortController();
    loadInquiries(controller.signal);
    return () => controller.abort();
  }, [user, loadInquiries]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const loggedIn = await login({ email: email.trim(), password });
      setPassword('');
      setBanner(null);
      withViewTransition(() => {
        setUser(loggedIn);
        setPage(1);
      });
    } catch (err) {
      setAuthError(err?.message || 'Invalid credentials or server unreachable.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Clear local auth view regardless of network flake
    }
    withViewTransition(() => {
      setUser(null);
      setBanner(null);
      setData({
        items: [],
        page: 1,
        limit: pageSize,
        total: 0,
        totalPages: 0,
        hasNext: false,
        hasPrev: false,
      });
    });
  };

  // Optimistic status update with automatic rollback on failure / 403 RBAC
  const handleStatusChange = async (inquiry, nextStatus) => {
    if (inquiry.status === nextStatus) return;
    const prevStatus = inquiry.status;
    setBanner(null);
    setPendingIds((prev) => ({ ...prev, [inquiry.id]: 'updating' }));

    setData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === inquiry.id ? { ...item, status: nextStatus } : item
      ),
    }));

    try {
      const updated = await updateInquiryStatus(inquiry.id, nextStatus, {
        version: inquiry.version,
      });
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === inquiry.id ? { ...item, ...updated } : item
        ),
      }));
      setBanner({
        type: 'success',
        message: `Updated ${inquiry.company} status to "${nextStatus}".`,
      });
    } catch (err) {
      // Roll back optimistic status change
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === inquiry.id ? { ...item, status: prevStatus } : item
        ),
      }));
      setBanner({
        type: 'error',
        message:
          err?.status === 403
            ? `RBAC denied (403): "${user?.role}" role cannot update inquiries. Reverted to "${prevStatus}".`
            : `${err?.message || 'Status update failed.'} Reverted to "${prevStatus}".`,
      });
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[inquiry.id];
        return next;
      });
    }
  };

  // Optimistic delete with automatic rollback to exact original index on failure / 403 RBAC
  const handleDelete = async (inquiry) => {
    const originalIndex = data.items.findIndex((i) => i.id === inquiry.id);
    if (originalIndex === -1) return;

    setBanner(null);
    setPendingIds((prev) => ({ ...prev, [inquiry.id]: 'deleting' }));

    setData((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== inquiry.id),
      total: Math.max(0, prev.total - 1),
    }));

    try {
      await deleteInquiry(inquiry.id);
      setBanner({
        type: 'success',
        message: `Deleted inquiry from ${inquiry.company}.`,
      });
    } catch (err) {
      // Roll back item to original position
      setData((prev) => {
        const restored = [...prev.items];
        restored.splice(Math.min(originalIndex, restored.length), 0, inquiry);
        return {
          ...prev,
          items: restored,
          total: prev.total + 1,
        };
      });
      setBanner({
        type: 'error',
        message:
          err?.status === 403
            ? `RBAC denied (403): "${user?.role}" role cannot delete inquiries. Restored ${inquiry.company}.`
            : `${err?.message || 'Delete failed.'} Restored ${inquiry.company}.`,
      });
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[inquiry.id];
        return next;
      });
    }
  };

  const handleFlushCache = async () => {
    setFlushing(true);
    setBanner(null);
    try {
      await flushCache();
      setBanner({ type: 'success', message: 'API cache flushed successfully.' });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err?.status === 403
            ? `RBAC denied (403): Only admins can flush the cache.`
            : err?.message || 'Cache flush failed.',
      });
    } finally {
      setFlushing(false);
    }
  };

  const resetFilters = () => {
    withViewTransition(() => {
      setQuery('');
      setStatusFilter('all');
      setPage(1);
    });
  };

  return (
    <section className="section-padding" aria-labelledby="admin-console-heading">
      <div className="container-site max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="section-badge">
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Team Portal
            </div>
            <h1
              id="admin-console-heading"
              tabIndex={-1}
              className="text-3xl sm:text-4xl font-extrabold tracking-tight outline-none"
            >
              Inquiry Triage Console
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Protected by HttpOnly Secure cookies, RBAC, and optimistic rollback on failure.
            </p>
          </div>

          {onBack && (
            <button type="button" onClick={onBack} className="btn-outline text-sm self-start sm:self-center">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Overview
            </button>
          )}
        </div>

        {authChecking ? (
          <div className="space-y-3" aria-busy="true">
            <InquirySkeletonRow />
            <InquirySkeletonRow />
          </div>
        ) : !user ? (
          <form
            onSubmit={handleLogin}
            className="master-card p-6 sm:p-8 max-w-md space-y-4"
            aria-labelledby="portal-signin-title"
          >
            <h2 id="portal-signin-title" className="text-xl font-bold">
              Staff Sign In
            </h2>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Sign in with your provisioned staff account to triage incoming project briefs.
            </p>

            <div>
              <label
                htmlFor={emailId}
                className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Staff Email
              </label>
              <input
                id={emailId}
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="form-input"
                placeholder="name@bitacloudinfotech.com"
              />
            </div>

            <div>
              <label
                htmlFor={passwordId}
                className="block text-xs font-semibold uppercase tracking-wider mb-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                Password
              </label>
              <input
                id={passwordId}
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="form-input"
                placeholder="Enter password"
              />
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="btn-primary w-full disabled:opacity-60"
            >
              {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {authSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <div className="space-y-5 min-w-0">
            {/* Session bar */}
            <div className="master-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="font-semibold text-sm truncate">{user.email}</span>
                <span
                  className="font-mono text-[11px] uppercase tracking-wider px-2.5 py-0.5 rounded-md border"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--accent-cyan-dim)',
                    color: 'var(--accent-cyan)',
                  }}
                >
                  {user.role || 'viewer'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={handleFlushCache}
                    disabled={flushing}
                    className="btn-outline text-xs py-2 px-3 min-h-[40px] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${flushing ? 'animate-spin' : ''}`} aria-hidden="true" />
                    Flush Cache
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadInquiries()}
                  disabled={loading}
                  className="btn-outline text-xs py-2 px-3 min-h-[40px]"
                  aria-label="Refresh inquiries"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="btn-outline text-xs py-2 px-3 min-h-[40px]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            </div>

            {banner && (
              <div
                role={banner.type === 'error' ? 'alert' : 'status'}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
                  banner.type === 'error'
                    ? 'border-red-500/40 bg-red-500/10 text-red-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                <div className="flex items-start gap-2 min-w-0">
                  {banner.type === 'error' ? (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{banner.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  aria-label="Dismiss notification"
                  className="shrink-0 p-1 rounded hover:opacity-80"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Filters */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filter inquiries by status"
                className="flex flex-wrap items-center gap-1.5"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => {
                  const active = statusFilter === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        withViewTransition(() => {
                          setStatusFilter(opt);
                          setPage(1);
                        })
                      }
                      className="inline-flex min-h-[40px] items-center rounded-lg border px-3 text-xs font-semibold capitalize transition-colors"
                      style={
                        active
                          ? {
                              background: 'var(--accent-cyan)',
                              color: 'var(--text-on-accent)',
                              borderColor: 'transparent',
                            }
                          : {
                              background: 'var(--bg-elevated)',
                              borderColor: 'var(--border-medium)',
                              color: 'var(--text-secondary)',
                            }
                      }
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>

              <div className="w-full md:w-72 relative min-w-0">
                <label htmlFor={searchId} className="sr-only">
                  Search inquiries
                </label>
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
                  placeholder="Search company or email…"
                  className="form-input pl-9 pr-9"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setPage(1);
                    }}
                    aria-label="Clear inquiry search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {listError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300"
              >
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{listError}</span>
              </div>
            )}

            {/* Inquiry rows */}
            <div className="space-y-3 min-h-[280px]" aria-busy={loading}>
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => <InquirySkeletonRow key={i} />)
              ) : listError ? null : data.items.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title="No inquiries found"
                  description={
                    query.trim() || statusFilter !== 'all'
                      ? 'No inquiries match your current search or status filter.'
                      : 'New project briefs submitted via the contact form will appear here.'
                  }
                  actionLabel="Reset filters"
                  onAction={query.trim() || statusFilter !== 'all' ? resetFilters : undefined}
                />
              ) : (
                data.items.map((inq) => {
                  const busy = Boolean(pendingIds[inq.id]);
                  const badgeStyle = STATUS_STYLES[inq.status] || STATUS_STYLES.new;
                  return (
                    <article
                      key={inq.id}
                      className="rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 min-h-[92px] transition-opacity"
                      style={{
                        background: 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        opacity: busy ? 0.72 : 1,
                      }}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-sm sm:text-base">{inq.company}</h3>
                          <span
                            className="font-mono text-[11px] uppercase px-2 py-0.5 rounded border"
                            style={{
                              color: badgeStyle.color,
                              borderColor: badgeStyle.border,
                              background: badgeStyle.bg,
                            }}
                          >
                            {inq.status}
                          </span>
                          <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                            {inq.service}
                          </span>
                        </div>
                        <p className="text-xs break-all" style={{ color: 'var(--text-secondary)' }}>
                          {inq.name} · {inq.email}
                          {inq.jobTitle ? ` · ${inq.jobTitle}` : ''}
                        </p>
                        <p className="text-sm line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                          {inq.message}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label htmlFor={`status-${inq.id}`} className="sr-only">
                          Status for {inq.company}
                        </label>
                        <select
                          id={`status-${inq.id}`}
                          value={inq.status}
                          disabled={busy}
                          onChange={(e) => handleStatusChange(inq, e.target.value)}
                          className="form-input min-h-[40px] py-1.5 px-3 text-xs font-semibold w-36 capitalize"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => handleDelete(inq)}
                          disabled={busy}
                          aria-label={`Delete inquiry from ${inq.company}`}
                          title={user.role === 'admin' ? 'Delete inquiry' : 'Admin role required to delete'}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors hover:border-red-400 hover:text-red-400 disabled:opacity-40"
                          style={{
                            borderColor: 'var(--border-medium)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })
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
              itemLabel="inquiries"
              disabled={loading}
            />
          </div>
        )}
      </div>
    </section>
  );
}
