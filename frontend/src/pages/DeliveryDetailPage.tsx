import { isAxiosError } from 'axios'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DeliveryStatusCode } from '../api/contracts'
import type {
  DeliveryAttemptDetails,
  GetDeliveryResponse,
} from '../api/contracts'
import { getDelivery } from '../services/deliveryService'
import {
  DeliveryStatus,
  DeliveryTimestamp,
} from '../components/DeliveryPresentation'
import CopyableValue from '../components/CopyableValue'
import { LoadingStatus, Skeleton, SkeletonRows } from '../components/Skeleton'
import { useDeliveryReplay } from '../hooks/useDeliveryReplay'

const retryDateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
})

const elapsedFormat = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'millisecond',
  maximumFractionDigits: 2,
})

function renderRetryDate(timestamp: string) {
  const date = new Date(timestamp)
  return (
    <time dateTime={timestamp}>
      {Number.isNaN(date.getTime()) ? timestamp : retryDateFormat.format(date)}
    </time>
  )
}

function formatResponseBody(body: string) {
  try {
    const parsed: unknown = JSON.parse(body)
    // Only change whitespace outside strings. Keep the original if parsing changes any value.
    const compact = body.replace(/"(?:[^"\\]|\\.)*"|\s+/g, (token) =>
      token.startsWith('"') ? token : '',
    )
    return JSON.stringify(parsed) === compact
      ? JSON.stringify(parsed, null, 2)
      : body
  } catch {
    return body
  }
}

function RequestHeaders({
  timestamp,
  signature,
}: {
  timestamp: string
  signature: string
}) {
  const date = /^\d+$/.test(timestamp)
    ? new Date(Number(timestamp) * 1000)
    : null

  return (
    <dl className="event-payload event-request-headers">
      <dt>Relay-Timestamp</dt>
      <dd>
        {timestamp ? <code>{timestamp}</code> : 'Not recorded'}
        {date && !Number.isNaN(date.getTime()) && (
          <time dateTime={date.toISOString()}>
            {retryDateFormat.format(date)}
          </time>
        )}
      </dd>
      <dt>Relay-Signature</dt>
      <dd>{signature ? <code>{signature}</code> : 'Not recorded'}</dd>
    </dl>
  )
}

function DeliveryAttemptRow({ attempt }: { attempt: DeliveryAttemptDetails }) {
  const bodyId = useId()
  const headersId = useId()
  const [expanded, setExpanded] = useState(false)
  const [headersExpanded, setHeadersExpanded] = useState(false)
  const body = attempt.responseBodyPreview
  const hasBody = body !== null && body.trim().length > 0
  const hasHeaders = Boolean(
    attempt.requestTimestamp || attempt.requestSignature,
  )

  return (
    <>
      <tr className="event-attempt-row" role="row">
        <td role="cell">
          <span className="event-attempt-label" aria-hidden="true">
            Attempt
          </span>
          {attempt.attemptNumber}
          {hasHeaders ? (
            <button
              type="button"
              className="event-attempt-toggle"
              aria-expanded={headersExpanded}
              aria-controls={headersId}
              aria-label={`${headersExpanded ? 'Hide' : 'View'} request headers for attempt ${attempt.attemptNumber}`}
              onClick={() => setHeadersExpanded(!headersExpanded)}
            >
              {headersExpanded ? 'Hide headers' : 'View headers'}
            </button>
          ) : (
            <span className="event-attempt-note">Headers not recorded</span>
          )}
        </td>
        <td role="cell">
          <span className="event-attempt-label" aria-hidden="true">
            Response
          </span>
          <span>{attempt.outcome ?? 'No response'}</span>
          {hasBody ? (
            <button
              type="button"
              className="event-attempt-toggle"
              aria-expanded={expanded}
              aria-controls={bodyId}
              aria-label={`${expanded ? 'Hide' : 'View'} response body for attempt ${attempt.attemptNumber}`}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Hide body' : 'View body'}
            </button>
          ) : (
            attempt.outcome !== null && (
              <span className="event-attempt-note">No response body</span>
            )
          )}
        </td>
        <td role="cell">
          <span className="event-attempt-label" aria-hidden="true">
            Elapsed
          </span>
          {attempt.durationMs === null
            ? 'Not recorded'
            : elapsedFormat.format(attempt.durationMs)}
        </td>
        <td role="cell">
          <span className="event-attempt-label" aria-hidden="true">
            Retry scheduled for
          </span>
          {attempt.retryScheduledFor === null
            ? '—'
            : renderRetryDate(attempt.retryScheduledFor)}
        </td>
      </tr>
      {hasHeaders && (
        <tr
          id={headersId}
          className="event-attempt-detail-row"
          role="row"
          hidden={!headersExpanded}
        >
          <td colSpan={4} role="cell">
            {headersExpanded && (
              <RequestHeaders
                timestamp={attempt.requestTimestamp}
                signature={attempt.requestSignature}
              />
            )}
          </td>
        </tr>
      )}
      {hasBody && (
        <tr
          id={bodyId}
          className="event-attempt-detail-row"
          role="row"
          hidden={!expanded}
        >
          <td colSpan={4} role="cell">
            {expanded && (
              <pre
                className="event-payload event-response-body"
                tabIndex={0}
                role="region"
                aria-label={`Response body for attempt ${attempt.attemptNumber}`}
              >
                <code>{formatResponseBody(body)}</code>
              </pre>
            )}
          </td>
        </tr>
      )}
    </>
  )
}

function DeliveryDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<
    GetDeliveryResponse | 'loading' | 'not-found' | 'error'
  >('loading')
  const [request, setRequest] = useState(0)
  const [refreshError, setRefreshError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const delivery = typeof detail === 'object' ? detail : null
  const onStatus = useCallback((response: GetDeliveryResponse) => {
    setDetail(response)
    setRefreshError('')
  }, [])
  const replay = useDeliveryReplay(onStatus)
  const trackDelivery = replay.trackDelivery
  const queued = replay.queuedDeliveryIds.includes(id)
  const tracking = replay.pendingDeliveryIds.includes(id)
  const sending = replay.replayingDeliveryId === id
  const canReplay = delivery?.canReplay && !tracking
  const canRefresh =
    tracking || delivery?.status === DeliveryStatusCode.InProgress

  useEffect(() => {
    heading.current?.focus()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    getDelivery(id, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return
        setDetail(response)
        setRefreshError('')
        if (response.status === DeliveryStatusCode.InProgress) {
          trackDelivery(response, 'details')
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const notFound = isAxiosError(error) && error.response?.status === 404
        setDetail((previous) =>
          notFound
            ? 'not-found'
            : typeof previous === 'object'
              ? previous
              : 'error',
        )
        if (!notFound)
          setRefreshError('Unable to refresh delivery status. Try again.')
      })

    return () => controller.abort()
  }, [id, request, trackDelivery])

  function retry() {
    if (tracking) {
      replay.refreshStatus()
      return
    }
    replay.reset()
    if (!delivery) {
      heading.current?.focus()
      setDetail('loading')
    }
    setRequest((previous) => previous + 1)
  }

  return (
    <main className="workspace-page">
      <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
        <Link to="/deliveries">Deliveries</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Delivery details</span>
      </nav>
      <header className="workspace-heading">
        <div className="page-heading">
          <h1 className="event-detail-title" ref={heading} tabIndex={-1}>
            {delivery?.eventType ?? 'Delivery details'}
          </h1>
          {delivery && (
            <div className="delivery-detail-status">
              <DeliveryStatus status={delivery.status} queued={queued} />
              {delivery.failureReason && (
                <p className="delivery-failure-reason">
                  {queued || delivery.status === DeliveryStatusCode.InProgress
                    ? 'Previous failure: '
                    : ''}
                  {delivery.failureReason}
                </p>
              )}
            </div>
          )}
        </div>
        {delivery && (canReplay || canRefresh) && (
          <button
            type="button"
            className="button button-secondary"
            aria-disabled={sending}
            onClick={() => {
              if (sending) return
              if (canRefresh) retry()
              else
                void replay.queueReplay(
                  { id, eventType: delivery.eventType },
                  'details',
                )
            }}
          >
            {canRefresh ? 'Refresh status' : sending ? 'Queuing…' : 'Replay'}
          </button>
        )}
      </header>

      {replay.feedback && (
        <div
          className={`content-state${replay.feedback.error ? ' content-state-error' : ''}`}
        >
          <p role={replay.feedback.error ? 'alert' : 'status'}>
            {replay.feedback.message}
          </p>
          {replay.feedback.error && !tracking && canReplay && (
            <button
              className="button button-secondary"
              type="button"
              onClick={retry}
            >
              Refresh status
            </button>
          )}
        </div>
      )}

      {delivery && refreshError && (
        <div className="content-state content-state-error">
          <p role="alert">{refreshError}</p>
          <button
            className="button button-secondary"
            type="button"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      )}

      {detail === 'loading' && (
        <LoadingStatus>Loading event details…</LoadingStatus>
      )}
      {detail === 'not-found' && (
        <p className="content-state content-state-error" role="alert">
          This delivery could not be found.
        </p>
      )}
      {detail === 'error' && (
        <div className="content-state content-state-error">
          <p role="alert">Unable to load delivery details.</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      )}

      {(delivery || detail === 'loading') && (
        <>
          <dl
            className="panel workspace-panel delivery-identity"
            aria-label="Delivery information"
            aria-busy={detail === 'loading'}
          >
            <div>
              <dt>Destination</dt>
              <dd>
                {delivery ? delivery.destinationUrl : <Skeleton width="75%" />}
              </dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>
                {delivery ? (
                  <DeliveryTimestamp timestamp={delivery.createdAt} />
                ) : (
                  <Skeleton width="9rem" />
                )}
              </dd>
            </div>
            <div>
              <dt>Delivery ID</dt>
              <dd>
                {delivery ? (
                  <CopyableValue value={delivery.id} label="delivery ID">
                    <code>{delivery.id}</code>
                  </CopyableValue>
                ) : (
                  <Skeleton width="85%" />
                )}
              </dd>
            </div>
            <div>
              <dt>Idempotency key</dt>
              <dd>
                {delivery ? (
                  <CopyableValue
                    value={delivery.idempotencyKey}
                    label="idempotency key"
                  >
                    <code>{delivery.idempotencyKey || '—'}</code>
                  </CopyableValue>
                ) : (
                  <Skeleton width="75%" />
                )}
              </dd>
            </div>
          </dl>
          <section
            className="panel workspace-panel"
            aria-labelledby="delivery-attempts"
          >
            <h2 id="delivery-attempts">Delivery attempts</h2>
            {delivery?.attempts.length === 0 ? (
              <p className="content-state">
                No delivery attempts recorded yet.
              </p>
            ) : (
              <div
                className="history-table event-attempts"
                role="region"
                aria-labelledby="delivery-attempts"
                tabIndex={delivery ? 0 : undefined}
              >
                <table
                  aria-labelledby="delivery-attempts"
                  role="table"
                  aria-busy={detail === 'loading'}
                >
                  <thead role="rowgroup">
                    <tr role="row">
                      <th scope="col" role="columnheader">
                        Attempt
                      </th>
                      <th scope="col" role="columnheader">
                        Response
                      </th>
                      <th scope="col" role="columnheader">
                        Elapsed
                      </th>
                      <th scope="col" role="columnheader">
                        Retry scheduled for
                      </th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {delivery ? (
                      delivery.attempts.map((attempt) => (
                        <DeliveryAttemptRow
                          key={attempt.id}
                          attempt={attempt}
                        />
                      ))
                    ) : (
                      <SkeletonRows className="event-attempt-row" count={2}>
                        <td>
                          <span className="event-attempt-label">Attempt</span>
                          <div className="skeleton-lines">
                            <Skeleton width="75%" />
                            <Skeleton width="55%" height="0.8125rem" />
                          </div>
                        </td>
                        <td>
                          <span className="event-attempt-label">Response</span>
                          <div className="skeleton-lines">
                            <Skeleton width="65%" />
                            <Skeleton width="50%" height="0.8125rem" />
                          </div>
                        </td>
                        <td>
                          <span className="event-attempt-label">Elapsed</span>
                          <Skeleton width="4rem" />
                        </td>
                        <td>
                          <span className="event-attempt-label">
                            Retry scheduled for
                          </span>
                          <Skeleton width="6rem" />
                        </td>
                      </SkeletonRows>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section
            className="panel workspace-panel"
            aria-labelledby="event-payload"
          >
            <h2 id="event-payload">Payload</h2>
            {delivery ? (
              <pre className="event-payload">
                <code>{delivery.payload}</code>
              </pre>
            ) : (
              <div className="event-payload skeleton-lines" aria-hidden="true">
                <Skeleton width="1rem" />
                <Skeleton width="35%" />
                <Skeleton width="55%" />
                <Skeleton width="42%" />
                <Skeleton width="1rem" />
              </div>
            )}
          </section>
        </>
      )}
    </main>
  )
}

export default function DeliveryDetailPage() {
  const { id } = useParams()
  return id ? <DeliveryDetail key={id} id={id} /> : null
}
