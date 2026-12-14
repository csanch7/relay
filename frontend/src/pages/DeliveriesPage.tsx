import { deliveryPath } from '../paths'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { DeliveryHistoryItem } from '../api/contracts'
import {
  DeliveryStatus,
  DeliveryTimestamp,
} from '../components/DeliveryPresentation'
import { listDeliveries } from '../services/deliveryService'

const deliveryCount = new Intl.NumberFormat()

export default function DeliveriesPage() {
  const [history, setHistory] = useState<
    DeliveryHistoryItem[] | 'loading' | 'error'
  >('loading')
  const [request, setRequest] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()

    listDeliveries(controller.signal)
      .then((deliveries) => {
        if (!controller.signal.aborted) setHistory(deliveries)
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistory('error')
      })

    return () => controller.abort()
  }, [request])

  function retry() {
    heading.current?.focus()
    setHistory('loading')
    setRequest((previous) => previous + 1)
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div className="page-heading">
          <h1 ref={heading} tabIndex={-1}>
            Deliveries
          </h1>
        </div>
      </header>

      <section
        className="panel workspace-panel delivery-panel event-history"
        aria-labelledby="delivery-history"
      >
        <div className="workspace-panel-heading delivery-heading">
          <h2 id="delivery-history">Delivery history</h2>
          {Array.isArray(history) && history.length > 0 && (
            <p className="event-history-total">
              {deliveryCount.format(history.length)}{' '}
              {history.length === 1 ? 'delivery' : 'deliveries'}
            </p>
          )}
        </div>

        {history === 'loading' && (
          <p
            className="content-state content-state-loading delivery-notice"
            role="status"
          >
            Loading delivery history…
          </p>
        )}
        {history === 'error' && (
          <div className="content-state content-state-error delivery-notice">
            <p role="alert">Unable to load delivery history.</p>
            <button
              className="button button-secondary"
              type="button"
              onClick={retry}
            >
              Try again
            </button>
          </div>
        )}
        {Array.isArray(history) &&
          (history.length === 0 ? (
            <div className="content-state delivery-notice">
              <p className="state-title">No deliveries yet</p>
              <p>Send a webhook event to see its delivery here.</p>
            </div>
          ) : (
            <table
              className="event-history-table"
              role="table"
              aria-labelledby="delivery-history"
            >
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Event and destination
                  </th>
                  <th
                    scope="col"
                    role="columnheader"
                    className="event-history-status"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    role="columnheader"
                    className="event-history-created"
                  >
                    Created
                  </th>
                  <th
                    scope="col"
                    role="columnheader"
                    className="event-history-attempts"
                  >
                    Attempts
                  </th>
                  <th
                    scope="col"
                    role="columnheader"
                    className="event-history-key"
                  >
                    Idempotency key
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {history.map((delivery) => (
                  <tr key={delivery.id} role="row">
                    <td
                      role="cell"
                      className="delivery-event event-history-event"
                    >
                      <Link to={deliveryPath(delivery.id)}>
                        {delivery.eventType}
                      </Link>
                      <span className="history-destination">
                        {delivery.destinationUrl}
                      </span>
                    </td>
                    <td role="cell" className="event-history-status">
                      <DeliveryStatus status={delivery.status} />
                    </td>
                    <td role="cell" className="event-history-created">
                      <span className="event-history-label" aria-hidden="true">
                        Created
                      </span>
                      <DeliveryTimestamp timestamp={delivery.createdAt} />
                    </td>
                    <td role="cell" className="event-history-attempts">
                      <span className="event-history-label" aria-hidden="true">
                        Attempts
                      </span>
                      {delivery.attemptCount}
                    </td>
                    <td role="cell" className="event-history-key">
                      <span className="event-history-label" aria-hidden="true">
                        Idempotency key
                      </span>
                      <code>{delivery.idempotencyKey || '—'}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
      </section>
    </main>
  )
}
