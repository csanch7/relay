import { useCallback, useEffect, useState } from 'react'
import type {
  GetDeliveryResponse,
  OverviewStats as Stats,
} from '../api/contracts'
import DeliveriesByStatus from '../components/DeliveriesByStatus'
import DeliveryQuota from '../components/DeliveryQuota'
import OverviewStats from '../components/OverviewStats'
import RecentDeliveries from '../components/RecentDeliveries'
import WorkspaceIcon from '../components/WorkspaceIcon'
import { getOverviewStats } from '../services/deliveryService'
import { useDeliveryReplay } from '../hooks/useDeliveryReplay'

function OverviewPage() {
  const [stats, setStats] = useState<Stats | 'loading' | 'error'>('loading')
  const [request, setRequest] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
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
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false)
      })

    return () => controller.abort()
  }, [request, backgroundRequest])

  function refresh() {
    if (replay.replayingDeliveryId !== null) return
    replay.reset()
    setRefreshing(true)
    if (stats === 'error') setStats('loading')
    setRequest((previous) => previous + 1)
  }

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div className="page-heading">
          <h1>Overview</h1>
        </div>
        <button
          className="button button-secondary delivery-refresh"
          type="button"
          aria-disabled={
            stats === 'loading' ||
            refreshing ||
            replay.replayingDeliveryId !== null
          }
          onClick={() => {
            if (stats !== 'loading' && !refreshing) refresh()
          }}
        >
          <WorkspaceIcon name="refresh" />
          {stats === 'loading' || refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>
      <div className="overview-summary">
        <OverviewStats
          stats={stats}
          onRetry={refresh}
          refreshing={refreshing}
        />
        <DeliveryQuota
          stats={stats}
          onRetry={refresh}
          refreshing={refreshing}
        />
      </div>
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
