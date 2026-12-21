import { useCallback, useEffect, useState } from 'react'
import type {
  GetDeliveryResponse,
  OverviewStats as Stats,
} from '../api/contracts'
import DeliveriesByStatus from '../components/DeliveriesByStatus'
import OverviewStats from '../components/OverviewStats'
import RecentDeliveries from '../components/RecentDeliveries'
import WorkspaceIcon from '../components/WorkspaceIcon'
import { getOverviewStats } from '../services/deliveryService'
import { useDeliveryReplay } from '../hooks/useDeliveryReplay'

function OverviewPage() {
  const [stats, setStats] = useState<Stats | 'loading' | 'error'>('loading')
  const [request, setRequest] = useState(0)
  const [backgroundRequest, setBackgroundRequest] = useState(0)
  const onStatus = useCallback(
    (_delivery: GetDeliveryResponse, changed: boolean) => {
      if (changed) setBackgroundRequest((current) => current + 1)
    },
    [],
  )
  const replay = useDeliveryReplay(onStatus)

  useEffect(() => {
    const controller = new AbortController()
    getOverviewStats(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setStats(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setStats('error')
      })

    return () => controller.abort()
  }, [request, backgroundRequest])

  function refresh() {
    if (replay.replayingDeliveryId !== null) return
    replay.reset()
    setStats('loading')
    setRequest((previous) => previous + 1)
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div className="page-heading">
          <h1>Overview</h1>
          <p>Monitor webhook deliveries and replay failures.</p>
        </div>
        <button
          className="button button-secondary delivery-refresh"
          type="button"
          aria-disabled={
            stats === 'loading' || replay.replayingDeliveryId !== null
          }
          onClick={() => {
            if (stats !== 'loading') refresh()
          }}
        >
          <WorkspaceIcon name="refresh" />
          {stats === 'loading' ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>
      <OverviewStats stats={stats} onRetry={refresh} />
      <div className="overview-operations">
        <div className="overview-status-events">
          <DeliveriesByStatus
            status="failed"
            request={request}
            backgroundRequest={backgroundRequest}
            onRefresh={refresh}
            replay={replay}
          />
          <DeliveriesByStatus
            status="in-progress"
            request={request}
            backgroundRequest={backgroundRequest}
            onRefresh={refresh}
            replay={replay}
          />
        </div>
        <RecentDeliveries
          request={request}
          backgroundRequest={backgroundRequest}
          onRefresh={refresh}
          replay={replay}
        />
      </div>
    </main>
  )
}

export default OverviewPage
