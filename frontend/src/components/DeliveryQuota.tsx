import type { OverviewStats } from '../api/contracts'
import { LoadingStatus, Skeleton } from './Skeleton'

const numberFormat = new Intl.NumberFormat()

function QuotaPeriod({
  label,
  limit,
  remaining,
}: {
  label: string
  limit?: number
  remaining?: number
}) {
  const loading = limit === undefined || remaining === undefined

  return (
    <div className="quota-period">
      <dt>{label}</dt>
      <dd>
        {loading ? (
          <>
            <Skeleton width="min(9rem, 100%)" />
            <Skeleton height="0.375rem" />
          </>
        ) : (
          <>
            <p className="quota-remaining">
              <strong>{numberFormat.format(remaining)}</strong> of{' '}
              {numberFormat.format(limit)} remaining
            </p>
            <progress
              className="quota-usage"
              aria-label={`${label} deliveries used`}
              value={limit - remaining}
              max={limit}
            />
          </>
        )}
      </dd>
    </div>
  )
}

export default function DeliveryQuota({
  stats,
  refreshing,
  onRetry,
}: {
  stats: OverviewStats | 'loading' | 'error'
  refreshing: boolean
  onRetry: () => void
}) {
  const data = typeof stats === 'object' ? stats : undefined

  return (
    <section
      className="panel workspace-panel"
      aria-labelledby="delivery-quota-title"
    >
      <div className="workspace-panel-heading">
        <h2 id="delivery-quota-title">Delivery quota</h2>
        <p>Day and month reset at 00:00 UTC</p>
      </div>
      {(stats === 'loading' || refreshing) && (
        <LoadingStatus>Loading delivery quota…</LoadingStatus>
      )}
      {stats === 'error' ? (
        <div className="content-state content-state-error">
          <p role="alert">Unable to load delivery quota.</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={onRetry}
          >
            Try again
          </button>
        </div>
      ) : (
        <dl
          className="quota-periods"
          aria-busy={stats === 'loading' || refreshing}
        >
          <QuotaPeriod
            label="Daily"
            limit={data?.dailyDeliveryLimit}
            remaining={data?.dailyDeliveriesRemaining}
          />
          <QuotaPeriod
            label="Monthly"
            limit={data?.monthlyDeliveryLimit}
            remaining={data?.monthlyDeliveriesRemaining}
          />
        </dl>
      )}
    </section>
  )
}
