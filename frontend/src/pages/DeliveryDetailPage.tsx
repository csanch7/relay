import { isAxiosError } from 'axios'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { DeliveryStatusCode } from '../api/contracts'
import type {
  DeliveryAttemptDetails,
  GetDeliveryResponse,
} from '../api/contracts'
import { getDelivery } from '../services/deliveryService'
import { DeliveryStatus } from '../components/DeliveryPresentation'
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
  const heading = useRef<HTMLHeadingElement>(null)
  const delivery = typeof detail === 'object' ? detail : null
  const replay = useDeliveryReplay()
  const queued = replay.queuedDeliveryIds.includes(id)
  const sending = replay.replayingDeliveryId === id
  const canReplay = delivery?.canReplay && !queued
  const canRefresh =
    queued || delivery?.status === DeliveryStatusCode.InProgress

  useEffect(() => {
    heading.current?.focus()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    getDelivery(id, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setDetail(response)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const notFound = isAxiosError(error) && error.response?.status === 404
        setDetail(notFound ? 'not-found' : 'error')
      })

    return () => controller.abort()
  }, [id, request])

  function retry() {
    heading.current?.focus()
    replay.reset()
    setDetail('loading')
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
            <div>
              <DeliveryStatus status={delivery.status} queued={queued} />
              {delivery.failureReason && <p>{delivery.failureReason}</p>}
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
        <p
          className={`content-state${replay.feedback.error ? ' content-state-error' : ''}`}
          role={replay.feedback.error ? 'alert' : 'status'}
        >
          {replay.feedback.message}
        </p>
      )}

      {detail === 'loading' && (
        <p className="content-state content-state-loading" role="status">
          Loading event details…
        </p>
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

      {delivery && (
        <>
          <section
            className="panel workspace-panel"
            aria-labelledby="delivery-attempts"
          >
            <h2 id="delivery-attempts">Delivery attempts</h2>
            {delivery.attempts.length === 0 ? (
              <p className="content-state">
                No delivery attempts recorded yet.
              </p>
            ) : (
              <div
                className="history-table event-attempts"
                role="region"
                aria-labelledby="delivery-attempts"
                tabIndex={0}
              >
                <table aria-labelledby="delivery-attempts" role="table">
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
                    {delivery.attempts.map((attempt) => (
                      <DeliveryAttemptRow key={attempt.id} attempt={attempt} />
                    ))}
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
            <pre className="event-payload">
              <code>{delivery.payload}</code>
            </pre>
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
