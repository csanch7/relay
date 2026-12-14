import { useState } from 'react'
import type { DeliverySummary } from '../api/contracts'
import { replayDelivery } from '../services/deliveryService'

type ReplaySection = 'today' | 'failed' | 'details'

export function useDeliveryReplay() {
  const [replayingDeliveryId, setReplayingDeliveryId] = useState<string | null>(
    null,
  )
  const [queuedDeliveryIds, setQueuedDeliveryIds] = useState<string[]>([])
  const [feedback, setFeedback] = useState<{
    section: ReplaySection
    message: string
    error: boolean
  } | null>(null)

  function reset() {
    setQueuedDeliveryIds([])
    setFeedback(null)
  }

  async function queueReplay(
    delivery: Pick<DeliverySummary, 'id' | 'eventType'>,
    section: ReplaySection,
  ) {
    if (replayingDeliveryId !== null || queuedDeliveryIds.includes(delivery.id))
      return

    setFeedback(null)
    setReplayingDeliveryId(delivery.id)
    try {
      await replayDelivery(delivery.id)
      setQueuedDeliveryIds((ids) => [...ids, delivery.id])
      setFeedback({
        section,
        message: `Replay queued for ${delivery.eventType}. Refresh to check its status.`,
        error: false,
      })
    } catch {
      setFeedback({
        section,
        message: `Could not replay ${delivery.eventType}. Try again.`,
        error: true,
      })
    } finally {
      setReplayingDeliveryId(null)
    }
  }

  return {
    replayingDeliveryId,
    queuedDeliveryIds,
    feedback,
    reset,
    queueReplay,
  }
}

export type DeliveryReplay = ReturnType<typeof useDeliveryReplay>
