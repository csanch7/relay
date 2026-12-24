import { useCallback, useEffect, useState } from 'react'
import { isAxiosError } from 'axios'
import { DeliveryStatusCode } from '../api/contracts'
import type { DeliverySummary, GetDeliveryResponse } from '../api/contracts'
import { getDelivery, replayDelivery } from '../services/deliveryService'

type ReplaySection = 'today' | 'failed' | 'details'
type ReplayTarget = Pick<DeliverySummary, 'id' | 'eventType'>

interface TrackedDelivery extends ReplayTarget {
  section: ReplaySection
  status?: DeliveryStatusCode
}

interface ReplayFeedback {
  deliveryId: string
  section: ReplaySection
  message: string
  error: boolean
}

const pollInterval = 3000

export function useDeliveryReplay(
  onStatus: (delivery: GetDeliveryResponse, changed: boolean) => void,
) {
  const [replayingDeliveryId, setReplayingDeliveryId] = useState<string | null>(
    null,
  )
  const [tracking, setTracking] = useState<TrackedDelivery[]>([])
  const [feedback, setFeedback] = useState<ReplayFeedback | null>(null)
  const [pollRequest, setPollRequest] = useState(0)
  const pendingDeliveryIds = tracking.map(({ id }) => id)
  const queuedDeliveryIds = tracking
    .filter(({ status }) => status === undefined)
    .map(({ id }) => id)

  useEffect(() => {
    if (!tracking.length) return
    const controller = new AbortController()
    let timer: number | undefined

    async function poll() {
      const results = await Promise.all(
        tracking.map(async (target) => {
          try {
            const delivery = await getDelivery(target.id, controller.signal)
            return { target, delivery, unavailable: false }
          } catch (error) {
            const unavailable =
              isAxiosError(error) &&
              (error.response?.status === 404 ||
                error.response?.status === 401 ||
                error.response?.status === 403)
            return { target, delivery: null, unavailable }
          }
        }),
      )
      if (controller.signal.aborted) return

      const finished = new Set<string>()
      const started = new Set<string>()
      for (const { target, delivery, unavailable } of results) {
        if (!delivery) {
          if (unavailable) finished.add(target.id)
          setFeedback((current) => {
            if (current && current.deliveryId !== target.id) return current
            return {
              deliveryId: target.id,
              section: target.section,
              message: unavailable
                ? 'Delivery status is unavailable. Refresh to check again.'
                : 'Unable to check delivery status. Retrying automatically…',
              error: true,
            }
          })
          continue
        }

        const complete = delivery.status !== DeliveryStatusCode.InProgress
        onStatus(delivery, delivery.status !== target.status)
        if (complete) {
          finished.add(target.id)
          setFeedback((current) => {
            if (current && current.deliveryId !== target.id) return current
            return {
              deliveryId: target.id,
              section: target.section,
              message:
                delivery.status === DeliveryStatusCode.Delivered
                  ? `Delivery completed for ${target.eventType}.`
                  : `Delivery failed for ${target.eventType}. Review the latest attempt.`,
              error: delivery.status === DeliveryStatusCode.Failed,
            }
          })
        } else {
          if (target.status === undefined) started.add(target.id)
          setFeedback((current) =>
            current?.deliveryId === target.id && current.error ? null : current,
          )
        }
      }

      if (finished.size || started.size) {
        setTracking((current) =>
          current
            .filter(({ id }) => !finished.has(id))
            .map((target) =>
              started.has(target.id)
                ? { ...target, status: DeliveryStatusCode.InProgress }
                : target,
            ),
        )
      }
      timer = window.setTimeout(poll, pollInterval)
    }

    void poll()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [tracking, onStatus, pollRequest])

  const trackDelivery = useCallback(
    ({ id, eventType }: ReplayTarget, section: ReplaySection) => {
      setTracking((current) =>
        current.some((target) => target.id === id)
          ? current
          : [
              ...current,
              {
                id,
                eventType,
                section,
                status: DeliveryStatusCode.InProgress,
              },
            ],
      )
    },
    [],
  )

  function reset() {
    setFeedback(null)
  }

  function refreshStatus() {
    setPollRequest((current) => current + 1)
  }

  async function queueReplay(delivery: ReplayTarget, section: ReplaySection) {
    if (
      replayingDeliveryId !== null ||
      pendingDeliveryIds.includes(delivery.id)
    )
      return

    setFeedback(null)
    setReplayingDeliveryId(delivery.id)
    try {
      await replayDelivery(delivery.id)
      setTracking((current) => [
        ...current,
        { id: delivery.id, eventType: delivery.eventType, section },
      ])
      setFeedback({
        deliveryId: delivery.id,
        section,
        message: `Replay queued for ${delivery.eventType}.`,
        error: false,
      })
    } catch (error) {
      const response = isAxiosError<{ detail?: string }>(error)
        ? error.response
        : undefined
      const conflict = response?.status === 409
      const quotaMessage =
        response?.status === 429
          ? (response.data?.detail ?? 'Replay limit reached. Try again later.')
          : undefined
      setFeedback({
        deliveryId: delivery.id,
        section,
        message:
          quotaMessage ??
          (conflict
            ? 'This delivery can no longer be replayed. Refresh to check its status.'
            : `Could not confirm replay for ${delivery.eventType}. Refresh to check its status before trying again.`),
        error: true,
      })
    } finally {
      setReplayingDeliveryId(null)
    }
  }

  return {
    replayingDeliveryId,
    pendingDeliveryIds,
    queuedDeliveryIds,
    feedback,
    reset,
    refreshStatus,
    trackDelivery,
    queueReplay,
  }
}

export type DeliveryReplay = ReturnType<typeof useDeliveryReplay>
