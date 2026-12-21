import type { OverviewStats as Stats } from '../api/contracts'
import { LoadingStatus, Skeleton } from './Skeleton'

const latencyFormat = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'millisecond',
  maximumFractionDigits: 1,
})

const sampleCountFormat = new Intl.NumberFormat()

function formatLatency(milliseconds: number | null) {
  return milliseconds === null ? 'No data' : latencyFormat.format(milliseconds)
}

interface OverviewStatsProps {
  stats: Stats | 'loading' | 'error'
  onRetry: () => void
  refreshing?: boolean
}

export default function OverviewStats({
  stats,
  onRetry,
  refreshing = false,
}: OverviewStatsProps) {
  return (
    <section
      className="panel workspace-panel"
      aria-labelledby="overview-stats-title"
    >
      <div className="workspace-panel-heading">
        <h2 id="overview-stats-title">Delivery metrics today</h2>
        {typeof stats === 'object' && stats.latencySampleCount > 0 && (
          <p>
            Latency based on{' '}
            {sampleCountFormat.format(stats.latencySampleCount)}{' '}
            {stats.latencySampleCount === 1 ? 'attempt' : 'attempts'}
          </p>
        )}
      </div>
      {(stats === 'loading' || refreshing) && (
        <LoadingStatus>Loading delivery metrics…</LoadingStatus>
      )}
      {stats === 'error' ? (
        <div className="content-state content-state-error">
          <p role="alert">Unable to load delivery metrics.</p>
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
          className="overview-metrics"
          aria-busy={stats === 'loading' || refreshing}
        >
          <div>
            <dt>Delivery success rate</dt>
            <dd
              className={
                stats !== 'loading' && stats.successRatePercentage === null
                  ? 'metric-unavailable'
                  : undefined
              }
            >
              {stats === 'loading' ? (
                <Skeleton width="4.5rem" />
              ) : (
                (stats.successRatePercentage ?? 'No data')
              )}
            </dd>
          </div>
          <div>
            <dt>Average latency</dt>
            <dd
              className={
                stats !== 'loading' && stats.averageLatencyMs === null
                  ? 'metric-unavailable'
                  : undefined
              }
            >
              {stats === 'loading' ? (
                <Skeleton width="5.5rem" />
              ) : (
                formatLatency(stats.averageLatencyMs)
              )}
            </dd>
          </div>
          <div>
            <dt>P95 latency</dt>
            <dd
              className={
                stats !== 'loading' && stats.p95LatencyMs === null
                  ? 'metric-unavailable'
                  : undefined
              }
            >
              {stats === 'loading' ? (
                <Skeleton width="5.5rem" />
              ) : (
                formatLatency(stats.p95LatencyMs)
              )}
            </dd>
          </div>
        </dl>
      )}
    </section>
  )
}
