/**
 * Dimension-matched skeleton loaders so async catalog & inquiry loads
 * never cause cumulative layout shift (CLS = 0).
 */

export function ServiceSkeletonCard() {
  return (
    <article
      className="master-card p-6 flex flex-col min-h-[272px]"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="skeleton-block h-3.5 w-24" />
        <div className="skeleton-block h-5 w-16 rounded-md" />
      </div>
      <div className="skeleton-block h-6 w-4/5 mb-3" />
      <div className="space-y-2 mb-5 flex-1">
        <div className="skeleton-block h-3.5 w-full" />
        <div className="skeleton-block h-3.5 w-11/12" />
        <div className="skeleton-block h-3.5 w-3/4" />
      </div>
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-4 w-4 rounded-full shrink-0" />
          <div className="skeleton-block h-3 w-4/5" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-4 w-4 rounded-full shrink-0" />
          <div className="skeleton-block h-3 w-3/4" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-block h-4 w-4 rounded-full shrink-0" />
          <div className="skeleton-block h-3 w-2/3" />
        </div>
      </div>
    </article>
  );
}

export function CaseSkeletonCard() {
  return (
    <article
      className="master-card p-6 flex flex-col gap-4 min-h-[264px]"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="skeleton-block h-3.5 w-32" />
        <div className="skeleton-block h-6 w-28 rounded" />
      </div>
      <div className="space-y-2">
        <div className="skeleton-block h-3.5 w-full" />
        <div className="skeleton-block h-3.5 w-5/6" />
      </div>
      <div className="space-y-2 flex-1">
        <div className="skeleton-block h-3.5 w-full" />
        <div className="skeleton-block h-3.5 w-4/5" />
      </div>
      <div
        className="flex flex-wrap gap-2 pt-3 border-t"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="skeleton-block h-5 w-24 rounded" />
        <div className="skeleton-block h-5 w-28 rounded" />
        <div className="skeleton-block h-5 w-16 rounded" />
      </div>
    </article>
  );
}

export function InquirySkeletonRow() {
  return (
    <div
      className="rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 min-h-[92px]"
      style={{
        background: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
      }}
      aria-hidden="true"
    >
      <div className="space-y-2 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="skeleton-block h-4 w-36" />
          <div className="skeleton-block h-4 w-24 rounded-full" />
        </div>
        <div className="skeleton-block h-3.5 w-56 max-w-full" />
        <div className="skeleton-block h-3.5 w-4/5 max-w-md" />
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <div className="skeleton-block h-10 w-32 rounded-lg" />
        <div className="skeleton-block h-10 w-10 rounded-lg" />
      </div>
    </div>
  );
}
