import { ChevronLeft, ChevronRight } from 'lucide-react';

function buildPageList(current, total) {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = new Set([1, total, current, current - 1, current + 1]);
  const sorted = Array.from(pages)
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);

  const output = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      output.push(`ellipsis-${sorted[i]}`);
    }
    output.push(sorted[i]);
  }
  return output;
}

export default function Pagination({
  page,
  totalPages,
  total,
  limit,
  hasNext,
  hasPrev,
  onPageChange,
  itemLabel = 'results',
  disabled = false,
}) {
  if (total === 0) return null;

  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  const pages = buildPageList(page, Math.max(1, totalPages));

  return (
    <nav
      aria-label={`Pagination for ${itemLabel}`}
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-6"
    >
      <p
        className="text-xs sm:text-sm font-mono tabular-nums"
        style={{ color: 'var(--text-muted)' }}
      >
        Showing <strong style={{ color: 'var(--text-primary)' }}>{start}–{end}</strong> of{' '}
        <strong style={{ color: 'var(--text-primary)' }}>{total}</strong> {itemLabel}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || !hasPrev}
          aria-label="Previous page"
          className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent-cyan)] hover:text-[var(--accent-cyan)]"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-medium)',
            color: 'var(--text-primary)',
          }}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Prev</span>
        </button>

        {pages.map((entry) =>
          typeof entry === 'string' ? (
            <span
              key={entry}
              className="px-1.5 text-sm select-none"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            >
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              disabled={disabled || entry === page}
              aria-current={entry === page ? 'page' : undefined}
              aria-label={`Page ${entry}`}
              className="inline-flex h-10 min-w-[40px] items-center justify-center rounded-lg border px-2.5 text-xs sm:text-sm font-bold tabular-nums transition-colors disabled:cursor-default"
              style={
                entry === page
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
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || !hasNext}
          aria-label="Next page"
          className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:border-[var(--accent-cyan)] hover:text-[var(--accent-cyan)]"
          style={{
            background: 'var(--bg-elevated)',
            borderColor: 'var(--border-medium)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
