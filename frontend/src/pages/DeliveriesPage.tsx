import { deliveryPath } from '../paths'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DeliveryStatusCode, type DeliveryHistoryItem } from '../api/contracts'
import {
  DeliveryStatus,
  DeliveryTimestamp,
} from '../components/DeliveryPresentation'
import { listDeliveries } from '../services/deliveryService'
import type { DeliveryCursor } from '../services/deliveryService'
import ListPagination from '../components/ListPagination'
import SearchField from '../components/SearchField'
import { LoadingStatus, Skeleton, SkeletonRows } from '../components/Skeleton'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

export default function DeliveriesPage() {
  const [searchText, setSearchText] = useState('')
  const [status, setStatus] = useState<DeliveryStatusCode | undefined>()
  const debouncedSearchText = useDebouncedValue(searchText.trim())
  const heading = useRef<HTMLHeadingElement>(null)

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div className="page-heading">
          <h1 ref={heading} tabIndex={-1}>
            Deliveries
          </h1>
        </div>
      </header>
      <section className="panel workspace-list-panel">
        <div className="workspace-list-toolbar">
          <div
            className="delivery-filters"
            role="search"
            aria-label="Delivery filters"
          >
            <SearchField
              id="deliverySearch"
              label="Search deliveries"
              value={searchText}
              placeholder="Event, URL or idempotency key"
              onChange={setSearchText}
            />
            <div className="field">
              <label htmlFor="sltStatus">Status</label>
              <div className="filter-control">
                <select
                  id="sltStatus"
                  value={status ?? ''}
                  onChange={(event) => {
                    const value = event.target.value
                    setStatus(
                      Object.values(DeliveryStatusCode).find(
                        (code) => String(code) === value,
                      ),
                    )
                  }}
                >
                  <option value="">All statuses</option>
                  <option value={DeliveryStatusCode.InProgress}>
                    In Progress
                  </option>
                  <option value={DeliveryStatusCode.Delivered}>
                    Delivered
                  </option>
                  <option value={DeliveryStatusCode.Failed}>Failed</option>
                </select>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </div>
            </div>
          </div>
        </div>
        <DeliveryHistory
          key={`${status ?? 'all'}:${debouncedSearchText}`}
          searchText={debouncedSearchText}
          status={status}
          onRetry={() => heading.current?.focus()}
        />
      </section>
    </main>
  )
}

function DeliveryHistory({
  searchText,
  status,
  onRetry,
}: {
  searchText: string
  status?: DeliveryStatusCode
  onRetry: () => void
}) {
  const [history, setHistory] = useState<
    DeliveryHistoryItem[] | 'loading' | 'error'
  >('loading')
  const [request, setRequest] = useState(0)
  const [isPaging, setIsPaging] = useState(false)
  const [next, setNext] = useState<DeliveryCursor>()
  const [cursors, setCursors] = useState<DeliveryCursor[]>(() => [
    { createdAt: new Date().toISOString() },
  ])

  useEffect(() => {
    const controller = new AbortController()
    const cursor = cursors[cursors.length - 1]
    listDeliveries(cursor, { searchText, status }, controller.signal)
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
  }, [request, cursors, searchText, status])

  function retry() {
    onRetry()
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
    <div className="event-history">
      {history === 'loading' && (
        <LoadingStatus>Loading delivery history…</LoadingStatus>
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
      {(history === 'loading' || Array.isArray(history)) &&
        (Array.isArray(history) && history.length === 0 ? (
          <div className="content-state delivery-notice">
            <p className="state-title">
              {searchText || status !== undefined
                ? 'No matching deliveries'
                : 'No deliveries yet'}
            </p>
            {searchText || status !== undefined ? (
              <p>Try a different search or status.</p>
            ) : (
              <p>Send a webhook event to see its delivery here.</p>
            )}
          </div>
        ) : (
          <table
            className="event-history-table"
            role="table"
            aria-label="Delivery history"
            aria-busy={history === 'loading' || isPaging}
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
              {history === 'loading' ? (
                <SkeletonRows>
                  <td className="delivery-event event-history-event">
                    <div className="skeleton-lines">
                      <Skeleton width="50%" />
                      <Skeleton width="85%" height="0.8125rem" />
                    </div>
                  </td>
                  <td className="event-history-status">
                    <Skeleton width="5.5rem" height="1.25rem" />
                  </td>
                  <td className="event-history-created">
                    <span className="event-history-label" aria-hidden="true">
                      Created
                    </span>
                    <div className="skeleton-lines">
                      <Skeleton width="85%" />
                      <Skeleton width="65%" height="0.8125rem" />
                    </div>
                  </td>
                  <td className="event-history-attempts">
                    <span className="event-history-label" aria-hidden="true">
                      Attempts
                    </span>
                    <Skeleton width="1.25rem" />
                  </td>
                  <td className="event-history-key">
                    <span className="event-history-label" aria-hidden="true">
                      Idempotency key
                    </span>
                    <Skeleton width="72%" />
                  </td>
                </SkeletonRows>
              ) : (
                history.map((delivery) => (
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
                ))
              )}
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
    </div>
  )
}
