interface ListPaginationProps {
  label: string
  page: number
  loading: boolean
  canGoPrevious: boolean
  canGoNext: boolean
  onPrevious: () => void
  onNext: () => void
  compact?: boolean
}

export default function ListPagination({
  label,
  page,
  loading,
  canGoPrevious,
  canGoNext,
  onPrevious,
  onNext,
  compact = false,
}: ListPaginationProps) {
  if (compact && page === 1 && !loading && !canGoPrevious && !canGoNext) {
    return null
  }

  return (
    <nav
      className={
        compact ? 'list-pagination list-pagination-compact' : 'list-pagination'
      }
      aria-label={label}
      aria-busy={loading}
    >
      <span className="list-pagination-page" role="status">
        {loading ? 'Loading page…' : `Page ${page}`}
      </span>
      <div className="list-pagination-actions">
        <button
          className={compact ? 'button' : 'button button-secondary'}
          type="button"
          disabled={loading || !canGoPrevious}
          onClick={onPrevious}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m10 4-4 4 4 4" />
          </svg>
          <span className={compact ? 'visually-hidden' : undefined}>
            Previous
          </span>
        </button>
        <button
          className={compact ? 'button' : 'button button-secondary'}
          type="button"
          disabled={loading || !canGoNext}
          onClick={onNext}
        >
          <span className={compact ? 'visually-hidden' : undefined}>Next</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 4 4 4-4 4" />
          </svg>
        </button>
      </div>
    </nav>
  )
}
