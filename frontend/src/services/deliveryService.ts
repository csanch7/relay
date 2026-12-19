import {
  parseDeliveryHistory,
  parseDeliveryDetails,
  parseOverviewStats,
  parseDeliverySummaries,
} from '../api/contracts'
import { api } from './api'

export interface DeliveryCursor {
  createdAt: string
  id?: string
}

export async function listDeliveries(
  cursor: DeliveryCursor,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()

  params.set('dateCursor', cursor.createdAt)
  if (cursor.id) params.set('cursorId', cursor.id)

  const response = await api.get('deliveries', { params, signal })
  return parseDeliveryHistory(response.data)
}

async function getDeliverySummaries(
  path: string,
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  const response = await api.get(path, {
    params: { dateCursor: cursor?.createdAt, cursorId: cursor?.id },
    signal,
  })
  return parseDeliverySummaries(response.data)
}

export function getRecentDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  return getDeliverySummaries('deliveries/recent', cursor, signal)
}

export function getInProgressDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  return getDeliverySummaries('deliveries/in-progress', cursor, signal)
}

export function getFailedDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  return getDeliverySummaries('deliveries/failed', cursor, signal)
}

export async function getOverviewStats(signal: AbortSignal) {
  const response = await api.get('deliveries/stats', { signal })
  return parseOverviewStats(response.data)
}

export async function getDelivery(id: string, signal: AbortSignal) {
  const response = await api.get(`deliveries/${encodeURIComponent(id)}`, {
    signal,
  })
  return parseDeliveryDetails(response.data)
}

export async function replayDelivery(id: string) {
  await api.post(`deliveries/${encodeURIComponent(id)}/replay`)
}
