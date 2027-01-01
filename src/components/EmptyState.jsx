import { RotateCcw, SearchX } from 'lucide-react';

export default function EmptyState({
  icon: Icon = SearchX,
  title = 'No matching results',
  description = 'Try clearing your search term or selecting another category.',
  actionLabel = 'Reset filters',
  onAction,
  minHeightClass = 'min-h-[264px]',
}) {
  return (
    <div
      className={`master-card flex flex-col items-center justify-center text-center px-6 py-12 ${minHeightClass}`}
      role="status"
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-xl border mb-4"
        style={{
          background: 'var(--accent-cyan-dim)',
          borderColor: 'var(--border-strong)',
          color: 'var(--accent-cyan)',
        }}
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-bold mb-1.5">{title}</h3>
      <p className="text-sm max-w-md mb-6" style={{ color: 'var(--text-secondary)' }}>
        {description}
      </p>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-outline text-sm"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}
