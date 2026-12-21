import {
  parseDeliveryHistory,
  parseDeliveryDetails,
  parseOverviewStats,
  parseDeliverySummaries,
  DeliveryStatusCode,
} from '../api/contracts'
import { api } from './api'

export interface DeliveryCursor {
  createdAt: string
  id?: string
}

export async function listDeliveries(
  cursor: DeliveryCursor | undefined,
  {
    searchText,
    status,
    pageSize,
  }: { searchText?: string; status?: DeliveryStatusCode; pageSize?: number },
  signal?: AbortSignal,
) {
  const response = await api.get('deliveries', {
    params: {
      dateCursor: cursor?.createdAt,
      cursorId: cursor?.id,
      searchText,
      status,
      pageSize,
    },
    signal,
  })
  return parseDeliveryHistory(response.data)
}

export async function getRecentDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  const response = await api.get('deliveries/recent', {
    params: { dateCursor: cursor?.createdAt, cursorId: cursor?.id },
    signal,
  })
  return parseDeliverySummaries(response.data)
}

export function getInProgressDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  return listDeliveries(
    cursor,
    { status: DeliveryStatusCode.InProgress, pageSize: 6 },
    signal,
  )
}

export function getFailedDeliveries(
  cursor: DeliveryCursor | undefined,
  signal: AbortSignal,
) {
  return listDeliveries(
    cursor,
    { status: DeliveryStatusCode.Failed, pageSize: 6 },
    signal,
  )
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
