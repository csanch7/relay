export interface Destination {
  id: string
  url: string
  eventType: string
  isActive: boolean
}

export interface SignedDestination extends Pick<
  Destination,
  'id' | 'url' | 'eventType'
> {
  encryptedSigningSecret: string
}

export interface SessionResponse {
  authenticated: boolean
  admin: boolean
}

export interface RotateApiKeyResponse {
  apiKey: string
}

export interface CreateDestinationResponse extends Destination {
  signingSecret: string
}

export interface DestinationActivityResponse {
  isActive: boolean
}

export const DeliveryStatusCode = {
  Failed: 0,
  Delivered: 1,
  InProgress: 2,
} as const

export type DeliveryStatusCode =
  (typeof DeliveryStatusCode)[keyof typeof DeliveryStatusCode]

export interface CreateDestinationRequest {
  url: string
  eventType: string
}

export interface GetDeliveryResponse {
  id: string
  destinationUrl: string
  idempotencyKey: string
  createdAt: string
  status: DeliveryStatusCode
  canReplay: boolean
  failureReason: string | null
  eventType: string
  payload: string
  attempts: DeliveryAttemptDetails[]
}

export interface DeliveryAttemptDetails {
  id: string
  requestTimestamp: string
  requestSignature: string
  outcome: string | null
  responseBodyPreview: string | null
  durationMs: number | null
  retryScheduledFor: string | null
  attemptNumber: number
}

interface DeliveryListItem {
  id: string
  eventType: string
  status: DeliveryStatusCode
  destinationUrl: string
  attemptCount: number
  createdAt: string
}

export interface DeliverySummary extends DeliveryListItem {
  canReplay: boolean
  deliveredAt: string | null
}

export interface DeliveryHistoryItem extends DeliverySummary {
  idempotencyKey: string
}

export interface OverviewStats {
  successRatePercentage: string | null
  averageLatencyMs: number | null
  p95LatencyMs: number | null
  latencySampleCount: number
  dailyDeliveryLimit: number
  dailyDeliveriesRemaining: number
  monthlyDeliveryLimit: number
  monthlyDeliveriesRemaining: number
}

export interface RegistrationRequest {
  email: string
  password: string
}

export interface RegistrationResponse {
  apiKey: string
}

type ApiObject = Record<string, unknown>

function contractError(name: string): never {
  throw new Error(`Invalid API response: ${name}`)
}

function readObject(value: unknown, name: string): ApiObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return contractError(name)
  }
  return value as ApiObject
}

function readList(value: unknown, name: string): unknown[] {
  return Array.isArray(value) ? value : contractError(name)
}

function readString(record: ApiObject, key: string) {
  const value = record[key]
  return typeof value === 'string' ? value : contractError(key)
}

function readBoolean(record: ApiObject, key: string) {
  const value = record[key]
  return typeof value === 'boolean' ? value : contractError(key)
}

function readNumber(record: ApiObject, key: string) {
  const value = record[key]
  return typeof value === 'number' ? value : contractError(key)
}

function readNullable<T>(
  record: ApiObject,
  key: string,
  read: (record: ApiObject, key: string) => T,
): T | null {
  return record[key] === null ? null : read(record, key)
}

function readDeliveryStatus(record: ApiObject): DeliveryStatusCode {
  switch (record.status) {
    case DeliveryStatusCode.Failed:
    case DeliveryStatusCode.Delivered:
    case DeliveryStatusCode.InProgress:
      return record.status
    default:
      return contractError('delivery status')
  }
}

function readCanReplay(record: ApiObject, status: DeliveryStatusCode) {
  return typeof record.canReplay === 'boolean'
    ? record.canReplay
    : status === DeliveryStatusCode.Failed
}

function readDestinationFields(destination: ApiObject) {
  return {
    id: readString(destination, 'id'),
    url: readString(destination, 'url'),
    eventType: readString(destination, 'eventType'),
  }
}

function readDestination(destination: ApiObject): Destination {
  return {
    ...readDestinationFields(destination),
    isActive: readBoolean(destination, 'isActive'),
  }
}

function readDeliveryListItem(delivery: ApiObject): DeliveryListItem {
  return {
    id: readString(delivery, 'id'),
    eventType: readString(delivery, 'eventType'),
    status: readDeliveryStatus(delivery),
    destinationUrl: readString(delivery, 'destinationUrl'),
    attemptCount: readNumber(delivery, 'attemptCount'),
    createdAt: readString(delivery, 'createdAt'),
  }
}

function readDeliveryList(value: unknown) {
  const response = readObject(value, 'delivery list')
  return readList(response.deliveries, 'deliveries').map((delivery) =>
    readObject(delivery, 'delivery'),
  )
}

function readAttempt(value: unknown): DeliveryAttemptDetails {
  const attempt = readObject(value, 'delivery attempt')
  return {
    id: readString(attempt, 'id'),
    requestTimestamp: readString(attempt, 'requestTimestamp'),
    requestSignature: readString(attempt, 'requestSignature'),
    outcome: readNullable(attempt, 'outcome', readString),
    responseBodyPreview: readNullable(
      attempt,
      'responseBodyPreview',
      readString,
    ),
    durationMs: readNullable(attempt, 'durationMs', readNumber),
    retryScheduledFor: readNullable(attempt, 'retryScheduledFor', readString),
    attemptNumber: readNumber(attempt, 'attemptNumber'),
  }
}

export function parseOverviewStats(value: unknown): OverviewStats {
  const stats = readObject(value, 'overview stats')
  return {
    successRatePercentage: readNullable(
      stats,
      'successRatePercentage',
      readString,
    ),
    averageLatencyMs: readNullable(stats, 'averageLatencyMs', readNumber),
    p95LatencyMs: readNullable(stats, 'p95LatencyMs', readNumber),
    latencySampleCount: readNumber(stats, 'latencySampleCount'),
    dailyDeliveryLimit: readNumber(stats, 'dailyDeliveryLimit'),
    dailyDeliveriesRemaining: readNumber(stats, 'dailyDeliveriesRemaining'),
    monthlyDeliveryLimit: readNumber(stats, 'monthlyDeliveryLimit'),
    monthlyDeliveriesRemaining: readNumber(stats, 'monthlyDeliveriesRemaining'),
  }
}

export function parseCreatedDestinationResponse(
  value: unknown,
): CreateDestinationResponse {
  const destination = readObject(value, 'created destination')
  return {
    ...readDestination(destination),
    signingSecret: readString(destination, 'signingSecret'),
  }
}

export function parseDestinationActivityResponse(
  value: unknown,
): DestinationActivityResponse {
  return {
    isActive: readBoolean(
      readObject(value, 'destination activity'),
      'isActive',
    ),
  }
}

export function parseRegisteredUserResponse(
  value: unknown,
): RegistrationResponse {
  return { apiKey: readString(readObject(value, 'registration'), 'apiKey') }
}

export function parseDestinationListResponse(value: unknown): Destination[] {
  return readList(value, 'destinations').map((destination) =>
    readDestination(readObject(destination, 'destination')),
  )
}

export function parseSignedDestinationListResponse(
  value: unknown,
): SignedDestination[] {
  return readList(value, 'signed destinations').map((item) => {
    const destination = readObject(item, 'signed destination')
    return {
      ...readDestinationFields(destination),
      encryptedSigningSecret: readString(destination, 'signingSecret'),
    }
  })
}

export function parseDeliveryHistory(value: unknown): DeliveryHistoryItem[] {
  return readDeliveryList(value).map((delivery) => ({
    ...readDeliverySummary(delivery),
    idempotencyKey: readString(delivery, 'idempotencyKey'),
  }))
}

function readDeliverySummary(delivery: ApiObject): DeliverySummary {
  const summary = readDeliveryListItem(delivery)
  return {
    ...summary,
    deliveredAt: readNullable(delivery, 'deliveredAt', readString),
    canReplay: readCanReplay(delivery, summary.status),
  }
}

export function parseDeliverySummaries(value: unknown): DeliverySummary[] {
  return readDeliveryList(value).map(readDeliverySummary)
}

export function parseDeliveryDetails(value: unknown): GetDeliveryResponse {
  const delivery = readObject(value, 'delivery details')
  const status = readDeliveryStatus(delivery)
  return {
    id: readString(delivery, 'id'),
    destinationUrl: readString(delivery, 'destinationUrl'),
    idempotencyKey: readString(delivery, 'idempotencyKey'),
    createdAt: readString(delivery, 'createdAt'),
    status,
    canReplay: readCanReplay(delivery, status),
    failureReason:
      typeof delivery.failureReason === 'string'
        ? delivery.failureReason
        : null,
    eventType: readString(delivery, 'eventType'),
    payload:
      JSON.stringify(delivery.payload, null, 2) ?? contractError('payload'),
    attempts: readList(delivery.attempts, 'attempts').map(readAttempt),
  }
}

export function parseSessionResponse(value: unknown): SessionResponse {
  const session = readObject(value, 'session')
  return {
    authenticated: readBoolean(session, 'authenticated'),
    admin: readBoolean(session, 'admin'),
  }
}

export function parseRotateApiKeyResponse(
  value: unknown,
): RotateApiKeyResponse {
  return { apiKey: readString(readObject(value, 'API key rotation'), 'apiKey') }
}
