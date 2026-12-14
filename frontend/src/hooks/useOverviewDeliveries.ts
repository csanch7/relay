import { useEffect, useState } from 'react'
import type { DeliverySummary } from '../api/contracts'

export function useOverviewDeliveries(
  load: (signal: AbortSignal) => Promise<DeliverySummary[]>,
  request: number,
) {
  const [result, setResult] = useState<{
    deliveries: DeliverySummary[] | null
    request: number
    error: boolean
  }>({ deliveries: null, request: -1, error: false })

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((deliveries) => {
        if (!controller.signal.aborted)
          setResult({ deliveries, request, error: false })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult((previous) => ({ ...previous, request, error: true }))
        }
      })
    return () => controller.abort()
  }, [load, request])

  const loading = request !== result.request
  return {
    deliveries: result.deliveries,
    loading,
    error: !loading && result.error,
  }
}
