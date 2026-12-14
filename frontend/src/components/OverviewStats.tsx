import type { OverviewStats as Stats } from '../api/contracts'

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
}

export default function OverviewStats({ stats, onRetry }: OverviewStatsProps) {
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
      {stats === 'loading' ? (
        <p className="content-state content-state-loading" role="status">
          Loading delivery metrics…
        </p>
      ) : stats === 'error' ? (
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
        <dl className="overview-metrics">
          <div>
            <dt>Delivery success rate</dt>
            <dd>{stats.successRatePercentage ?? 'No data'}</dd>
          </div>
          <div>
            <dt>Average latency</dt>
            <dd>{formatLatency(stats.averageLatencyMs)}</dd>
          </div>
          <div>
            <dt>P95 latency</dt>
            <dd>{formatLatency(stats.p95LatencyMs)}</dd>
          </div>
        </dl>
      )}
    </section>
  )
}
