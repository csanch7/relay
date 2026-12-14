import {
  parseDeliveryHistory,
  parseDeliveryDetails,
  parseOverviewStats,
  parseDeliverySummaries,
} from '../api/contracts'
import { api } from './api'

export async function listDeliveries(signal?: AbortSignal) {
  const response = await api.get('deliveries', { signal })
  return parseDeliveryHistory(response.data)
}

async function getDeliverySummaries(path: string, signal: AbortSignal) {
  const response = await api.get(path, { signal })
  return parseDeliverySummaries(response.data)
}

export function getRecentDeliveries(signal: AbortSignal) {
  return getDeliverySummaries('deliveries/recent', signal)
}

export function getInProgressDeliveries(signal: AbortSignal) {
  return getDeliverySummaries('deliveries/in-progress', signal)
}

export function getFailedDeliveries(signal: AbortSignal) {
  return getDeliverySummaries('deliveries/failed', signal)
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
