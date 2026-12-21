import { useEffect, useState } from 'react'
import type { DeliverySummary } from '../api/contracts'
import type { DeliveryCursor } from '../services/deliveryService'

const firstPage: (DeliveryCursor | undefined)[] = [undefined]

export function useOverviewDeliveries(
  load: (
    cursor: DeliveryCursor | undefined,
    signal: AbortSignal,
  ) => Promise<DeliverySummary[]>,
  request: number,
  pageSize: number,
  backgroundRequest: number,
) {
  const [pagination, setPagination] = useState({ request, cursors: firstPage })
  const cursors =
    pagination.request === request ? pagination.cursors : firstPage
  const cursor = cursors[cursors.length - 1]
  const [result, setResult] = useState<{
    deliveries: DeliverySummary[] | null
    request: number
    backgroundRequest: number
    error: boolean
    cursor?: DeliveryCursor
    next?: DeliveryCursor
  }>({ deliveries: null, request: -1, backgroundRequest: -1, error: false })

  useEffect(() => {
    const controller = new AbortController()
    load(cursor, controller.signal)
      .then((deliveries) => {
        if (controller.signal.aborted) return
        if (deliveries.length === 0 && cursors.length > 1) {
          setPagination({ request, cursors: cursors.slice(0, -1) })
          return
        }

        const page = deliveries.slice(0, pageSize)
        const last = page.at(-1)
        setResult({
          deliveries: page,
          cursor,
          next:
            deliveries.length > pageSize && last
              ? { createdAt: last.createdAt, id: last.id }
              : undefined,
          request,
          backgroundRequest,
          error: false,
        })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult((previous) => ({
            ...previous,
            cursor,
            request,
            backgroundRequest,
            error: true,
          }))
        }
      })
    return () => controller.abort()
  }, [load, request, cursor, cursors, pageSize, backgroundRequest])

  const loading =
    request !== result.request ||
    cursor !== result.cursor ||
    backgroundRequest !== result.backgroundRequest
  const canGoNext = !loading && !result.error && !!result.next
  const canGoPrevious = !loading && cursors.length > 1

  function nextPage() {
    if (!canGoNext) return
    setPagination({ request, cursors: [...cursors, result.next] })
  }

  function previousPage() {
    if (!canGoPrevious) return
    setPagination({ request, cursors: cursors.slice(0, -1) })
  }

  return {
    deliveries: result.deliveries,
    loading,
    error: !loading && result.error,
    page: cursors.length,
    canGoNext,
    canGoPrevious,
    nextPage,
    previousPage,
  }
}
