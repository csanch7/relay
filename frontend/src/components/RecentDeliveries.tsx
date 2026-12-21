import { deliveryPath } from '../paths'
import { DeliveryStatusCode } from '../api/contracts'
import { Link } from 'react-router-dom'
import { getRecentDeliveries } from '../services/deliveryService'
import type { DeliveryReplay } from '../hooks/useDeliveryReplay'
import { useOverviewDeliveries } from '../hooks/useOverviewDeliveries'
import { DeliveryStatus, DeliveryTimestamp } from './DeliveryPresentation'
import ListPagination from './ListPagination'
import WorkspaceIcon from './WorkspaceIcon'
import { LoadingStatus, Skeleton, SkeletonRows } from './Skeleton'

interface RecentDeliveriesProps {
  request: number
  backgroundRequest: number
  onRefresh: () => void
  replay: DeliveryReplay
}

export default function RecentDeliveries({
  request,
  backgroundRequest,
  onRefresh,
  replay,
}: RecentDeliveriesProps) {
  const {
    deliveries,
    loading,
    error,
    page,
    canGoNext,
    canGoPrevious,
    nextPage,
    previousPage,
  } = useOverviewDeliveries(getRecentDeliveries, request, 15, backgroundRequest)
  const replayFeedback =
    replay.feedback?.section === 'today' ? replay.feedback : null

  return (
    <section
      className="panel workspace-panel delivery-panel"
      aria-labelledby="deliveries-today"
    >
      <div className="workspace-panel-heading delivery-heading">
        <h2 id="deliveries-today">Deliveries today</h2>
        {deliveries !== null && (
          <ListPagination
            compact
            label="Deliveries today pagination"
            page={page}
            loading={loading}
            canGoPrevious={canGoPrevious && replay.replayingDeliveryId === null}
            canGoNext={canGoNext && replay.replayingDeliveryId === null}
            onPrevious={previousPage}
            onNext={nextPage}
          />
        )}
      </div>
      {replayFeedback && (
        <p
          className={`delivery-notice${replayFeedback.error ? ' content-state-error' : ''}`}
          role={replayFeedback.error ? 'alert' : 'status'}
        >
          {replayFeedback.message}
        </p>
      )}
      {error && (
        <div className="content-state content-state-error delivery-notice">
          <p role="alert">Unable to load today’s deliveries.</p>
          {!deliveries && (
            <button
              className="button button-secondary"
              type="button"
              onClick={onRefresh}
            >
              Try again
            </button>
          )}
        </div>
      )}
      {loading && deliveries === null && (
        <LoadingStatus>Loading today’s deliveries…</LoadingStatus>
      )}
      {!error && deliveries?.length === 0 && (
        <div className="delivery-empty" role="status">
          <WorkspaceIcon name="deliveries" />
          <p className="delivery-empty-title">No deliveries today</p>
          <p>Send a webhook event to see its delivery here.</p>
        </div>
      )}
      {((deliveries === null && loading) ||
        (deliveries && deliveries.length > 0)) && (
        <table
          className="delivery-table"
          role="table"
          aria-labelledby="deliveries-today"
          aria-busy={loading}
        >
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                Event and destination
              </th>
              <th scope="col" role="columnheader">
                Status
              </th>
              <th scope="col" role="columnheader" className="delivery-count">
                Attempts
              </th>
              <th scope="col" role="columnheader">
                Created
              </th>
              <th scope="col" role="columnheader">
                Delivered at
              </th>
              <th scope="col" role="columnheader" className="delivery-action">
                Actions
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {deliveries === null ? (
              <SkeletonRows>
                <td className="delivery-event">
                  <div className="skeleton-lines">
                    <Skeleton width="56%" />
                    <Skeleton width="82%" height="0.8125rem" />
                  </div>
                </td>
                <td className="delivery-state">
                  <Skeleton width="5.5rem" height="1.25rem" />
                </td>
                <td className="delivery-count">
                  <span className="delivery-mobile-label">Attempts</span>
                  <Skeleton width="1.25rem" />
                </td>
                <td className="delivery-created">
                  <span className="delivery-mobile-label">Created</span>
                  <div className="skeleton-lines">
                    <Skeleton width="85%" />
                    <Skeleton width="60%" height="0.8125rem" />
                  </div>
                </td>
                <td className="delivery-delivered">
                  <span className="delivery-mobile-label">Delivered at</span>
                  <div className="skeleton-lines">
                    <Skeleton width="85%" />
                    <Skeleton width="60%" height="0.8125rem" />
                  </div>
                </td>
                <td className="delivery-action">
                  <Skeleton width="4rem" height="1.75rem" />
                </td>
              </SkeletonRows>
            ) : (
              deliveries.map((delivery) => {
                const wasQueued = replay.queuedDeliveryIds.includes(delivery.id)
                const pending = replay.pendingDeliveryIds.includes(delivery.id)
                const sending = replay.replayingDeliveryId === delivery.id
                const canReplay = delivery.canReplay

                return (
                  <tr key={delivery.id} role="row">
                    <td role="cell" className="delivery-event">
                      <Link to={deliveryPath(delivery.id)}>
                        {delivery.eventType}
                      </Link>
                      <span
                        className="history-destination"
                        title={delivery.destinationUrl}
                      >
                        {delivery.destinationUrl}
                      </span>
                    </td>
                    <td role="cell" className="delivery-state">
                      <DeliveryStatus
                        status={
                          pending
                            ? DeliveryStatusCode.InProgress
                            : delivery.status
                        }
                        queued={wasQueued}
                      />
                    </td>
                    <td role="cell" className="delivery-count">
                      <span
                        className="delivery-mobile-label"
                        aria-hidden="true"
                      >
                        Attempts
                      </span>
                      {delivery.attemptCount}
                    </td>
                    <td role="cell" className="delivery-created">
                      <span
                        className="delivery-mobile-label"
                        aria-hidden="true"
                      >
                        Created
                      </span>
                      <DeliveryTimestamp timestamp={delivery.createdAt} />
                    </td>
                    <td role="cell" className="delivery-delivered">
                      <span
                        className="delivery-mobile-label"
                        aria-hidden="true"
                      >
                        Delivered at
                      </span>
                      {delivery.deliveredAt === null ? (
                        <span
                          className="workspace-muted"
                          aria-label="Not recorded"
                        >
                          —
                        </span>
                      ) : (
                        <DeliveryTimestamp timestamp={delivery.deliveredAt} />
                      )}
                    </td>
                    <td role="cell" className="delivery-action">
                      {canReplay && (
                        <button
                          className="button button-secondary delivery-replay"
                          type="button"
                          aria-label={`Replay ${delivery.eventType}`}
                          aria-disabled={
                            replay.replayingDeliveryId !== null ||
                            loading ||
                            pending
                          }
                          onClick={() => {
                            if (
                              replay.replayingDeliveryId !== null ||
                              loading ||
                              pending
                            )
                              return
                            void replay.queueReplay(delivery, 'today')
                          }}
                        >
                          {sending ? 'Queuing…' : 'Replay'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      )}
    </section>
  )
}
