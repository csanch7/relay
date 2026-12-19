import { deliveryPath } from '../paths'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { DeliveryHistoryItem } from '../api/contracts'
import {
  DeliveryStatus,
  DeliveryTimestamp,
} from '../components/DeliveryPresentation'
import { listDeliveries } from '../services/deliveryService'
import type { DeliveryCursor } from '../services/deliveryService'
import ListPagination from '../components/ListPagination'

export default function DeliveriesPage() {
  const [history, setHistory] = useState<
    DeliveryHistoryItem[] | 'loading' | 'error'
  >('loading')
  const [request, setRequest] = useState(0)
  const [isPaging, setIsPaging] = useState(false)
  const [next, setNext] = useState<DeliveryCursor>()
  const [cursors, setCursors] = useState<DeliveryCursor[]>(() => [
    { createdAt: new Date().toISOString() },
  ])
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    const cursor = cursors[cursors.length - 1]
    listDeliveries(cursor, controller.signal)
      .then((deliveries) => {
        if (!controller.signal.aborted) {
          const page = deliveries.slice(0, 15)
          const last = page.at(-1)

          setHistory(page)
          setIsPaging(false)
          setNext(
            deliveries.length > 15 && last
              ? { createdAt: last.createdAt, id: last.id }
              : undefined,
          )
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setHistory('error')
          setIsPaging(false)
        }
      })

    return () => controller.abort()
  }, [request, cursors])

  function retry() {
    heading.current?.focus()
    setHistory('loading')
    setRequest((previous) => previous + 1)
  }

  function handleNext(next: DeliveryCursor) {
    setIsPaging(true)
    setCursors((prev) => [...prev, next])
  }

  function handlePrevious() {
    setIsPaging(true)
    setCursors((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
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

      <section className="panel workspace-panel delivery-panel event-history">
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
              aria-label="Delivery history"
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
        {(cursors.length > 1 ||
          next ||
          (Array.isArray(history) && history.length > 0)) && (
          <ListPagination
            label="Delivery history pagination"
            page={cursors.length}
            loading={isPaging}
            canGoPrevious={cursors.length > 1 && history !== 'loading'}
            canGoNext={!!next && Array.isArray(history)}
            onPrevious={handlePrevious}
            onNext={() => next && handleNext(next)}
          />
        )}
      </section>
    </main>
  )
}
