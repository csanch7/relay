import {
  parseDestinationListResponse,
  parseCreatedDestinationResponse,
  type Destination,
  parseGetDestinationResponse,
  type CreateDestinationRequest,
  type CreateDestinationResponse,
  parseDestinationActivityResponse,
  parseSignedDestinationListResponse,
  type SignedDestination,
} from '../api/contracts'
import { api } from './api'

export async function getDestination(
  destinationId: string,
  signal?: AbortSignal,
) {
  const response = await api.get(
    `/destinations/${encodeURIComponent(destinationId)}`,
    { signal },
  )
  return parseGetDestinationResponse(response.data)
}

export async function getDestinationList(
  cursorId: string | undefined,
  searchText: string,
  signal?: AbortSignal,
): Promise<Destination[]> {
  const response = await api.get('/destinations', {
    params: { cursorId, searchText },
    signal,
  })
  return parseDestinationListResponse(response.data)
}

export async function getSignedDestinationList(
  cursorId: string | undefined,
  signal?: AbortSignal,
): Promise<SignedDestination[]> {
  const response = await api.get('/destinations', {
    params: { cursorId },
    signal,
  })
  return parseSignedDestinationListResponse(response.data)
}

export async function createDestination(
  request: CreateDestinationRequest,
): Promise<CreateDestinationResponse> {
  const response = await api.post('/destinations', request)
  return parseCreatedDestinationResponse(response.data)
}

export async function archiveDestination(destinationId: string) {
  await api.delete(`/destinations/${encodeURIComponent(destinationId)}`)
}

export async function toggleDestinationActivity(destinationId: string) {
  const response = await api.post(
    `/destinations/${encodeURIComponent(destinationId)}/toggle`,
  )
  return parseDestinationActivityResponse(response.data)
}
