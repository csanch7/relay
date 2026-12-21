import { Link } from 'react-router-dom'
import { deliveryPath } from '../paths'
import {
  getFailedDeliveries,
  getInProgressDeliveries,
} from '../services/deliveryService'
import type { DeliveryReplay } from '../hooks/useDeliveryReplay'
import { useOverviewDeliveries } from '../hooks/useOverviewDeliveries'
import ListPagination from './ListPagination'
import { LoadingStatus, Skeleton } from './Skeleton'

const createdFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})

interface DeliveriesByStatusProps {
  status: 'failed' | 'in-progress'
  request: number
  backgroundRequest: number
  onRefresh: () => void
  replay: DeliveryReplay
}

export default function DeliveriesByStatus({
  status,
  request,
  backgroundRequest,
  onRefresh,
  replay,
}: DeliveriesByStatusProps) {
  const failed = status === 'failed'
  const headingId = `${status}-deliveries`
  const {
    deliveries,
    loading,
    error,
    page,
    canGoNext,
    canGoPrevious,
    nextPage,
    previousPage,
  } = useOverviewDeliveries(
    failed ? getFailedDeliveries : getInProgressDeliveries,
    request,
    5,
    backgroundRequest,
  )
  const feedback =
    failed && replay.feedback?.section === 'failed' ? replay.feedback : null

  return (
    <section
      className={`panel workspace-panel status-events${failed ? ' status-events-failed' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="workspace-panel-heading">
        <h2 id={headingId}>
          {failed ? 'Failed deliveries' : 'In-progress deliveries'}
        </h2>
        {deliveries !== null && (
          <ListPagination
            compact
            label={
              failed
                ? 'Failed deliveries pagination'
                : 'In-progress deliveries pagination'
            }
            page={page}
            loading={loading}
            canGoPrevious={canGoPrevious && replay.replayingDeliveryId === null}
            canGoNext={canGoNext && replay.replayingDeliveryId === null}
            onPrevious={previousPage}
            onNext={nextPage}
          />
        )}
      </div>
      {feedback && (
        <p
          className={
            feedback.error
              ? 'content-state content-state-error'
              : 'content-state'
          }
          role={feedback.error ? 'alert' : 'status'}
        >
          {feedback.message}
        </p>
      )}
      {error && (
        <div className="content-state content-state-error">
          <p role="alert">
            {failed
              ? 'Unable to load failed deliveries.'
              : 'Unable to load in-progress deliveries.'}
          </p>
          <button
            className="button button-secondary"
            type="button"
            onClick={onRefresh}
          >
            Try again
          </button>
        </div>
      )}
      {loading && deliveries === null && (
        <LoadingStatus>
          {failed
            ? 'Loading failed deliveries…'
            : 'Loading in-progress deliveries…'}
        </LoadingStatus>
      )}
      {loading && deliveries === null && (
        <ul className="status-events-list skeleton-list" aria-hidden="true">
          {[1, 2].map((row) => (
            <li key={row}>
              <div className="skeleton-lines">
                <Skeleton width="57%" />
                <Skeleton width="86%" height="0.8125rem" />
                <Skeleton width="72%" height="0.75rem" />
              </div>
              {failed && <Skeleton width="3.5rem" height="1.75rem" />}
            </li>
          ))}
        </ul>
      )}
      {!error && deliveries?.length === 0 && (
        <p className="status-events-empty">
          {failed
            ? 'No failed deliveries require attention.'
            : 'No deliveries in progress.'}
        </p>
      )}
      {deliveries && deliveries.length > 0 && (
        <ul className="status-events-list" aria-busy={loading}>
          {deliveries.map((delivery) => {
            const date = new Date(delivery.createdAt)
            const queued = replay.queuedDeliveryIds.includes(delivery.id)
            const pending = replay.pendingDeliveryIds.includes(delivery.id)
            const disabled =
              loading || error || replay.replayingDeliveryId !== null || pending

            return (
              <li key={delivery.id}>
                <div className="status-event-details">
                  <Link to={deliveryPath(delivery.id)}>
                    {delivery.eventType}
                  </Link>
                  <span
                    className="history-destination"
                    title={delivery.destinationUrl}
                  >
                    {delivery.destinationUrl}
                  </span>
                  <p className="status-event-meta">
                    <time dateTime={delivery.createdAt}>
                      {Number.isNaN(date.getTime())
                        ? delivery.createdAt
                        : createdFormat.format(date)}
                    </time>
                    <span>
                      {delivery.attemptCount}{' '}
                      {delivery.attemptCount === 1 ? 'attempt' : 'attempts'}
                    </span>
                  </p>
                </div>
                {failed && delivery.canReplay && (
                  <button
                    className="button button-secondary delivery-replay"
                    type="button"
                    aria-label={`Replay ${delivery.eventType}`}
                    aria-disabled={disabled}
                    onClick={() => {
                      if (!disabled) void replay.queueReplay(delivery, 'failed')
                    }}
                  >
                    {queued
                      ? 'Queued'
                      : pending
                        ? 'In progress'
                        : replay.replayingDeliveryId === delivery.id
                          ? 'Queuing…'
                          : 'Replay'}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
