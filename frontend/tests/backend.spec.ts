import { createHmac, randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import { DeliveryStatusCode } from '../src/api/contracts'
import type { CreateDestinationResponse } from '../src/api/contracts'
import {
  newAccountEmail,
  password,
  sendEvent,
  submitEvent,
  test as base,
} from './relay.fixture'

const eventType = 'order.created'

base('reports app health without requiring sign-in', async ({ request }) => {
  const response = await request.get('/healthz')
  expect(response.status()).toBe(200)
  expect(await response.text()).toBe('Healthy')
})

base(
  'rejects invalid registration email addresses',
  async ({ request, relay }) => {
    const invalidEmails = [
      'not-an-email',
      'relay@example',
      'relay user@example.test',
      'relay@@example.test',
      `${'a'.repeat(242)}@example.test`,
    ]
    for (const email of invalidEmails) {
      const response = await request.post('/api/register', {
        data: { email, password },
      })
      expect(response.status()).toBe(400)
      expect((await response.json()).errors.email).toEqual([
        'Enter a valid email address.',
      ])
    }
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Users').get()?.count,
    ).toBe(0)
  },
)

base(
  'rejects registrations missing any password requirement',
  async ({ request, relay }) => {
    const weakPasswords = [
      'Short1!',
      'lowercase123!',
      'UPPERCASE123!',
      'NoNumbersHere!',
      'NoSpecial1234',
    ]
    for (const weakPassword of weakPasswords) {
      const response = await request.post('/api/register', {
        data: { email: newAccountEmail(), password: weakPassword },
      })
      expect(response.status()).toBe(400)
      expect((await response.json()).errors.password).toEqual([
        'Password does not meet the requirements.',
      ])
    }
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Users').get()?.count,
    ).toBe(0)
  },
)

base(
  'validates credential limits and returns conflicts for duplicate emails',
  async ({ request, relay }) => {
    const email = newAccountEmail()
    const maximumPassword = password.padEnd(256, 'a')
    const registration = await request.post('/api/register', {
      data: { email, password: maximumPassword },
    })
    expect(registration.status()).toBe(200)

    const duplicate = await request.post('/api/register', {
      data: { email: email.toUpperCase(), password },
    })
    expect(duplicate.status()).toBe(409)

    const oversized = await request.post('/api/register', {
      data: { email: newAccountEmail(), password: `${maximumPassword}a` },
    })
    expect(oversized.status()).toBe(400)
    expect((await oversized.json()).errors.password).toEqual([
      'Password must be 256 characters or fewer.',
    ])

    const concurrentEmail = newAccountEmail()
    const registrations = await Promise.all(
      Array.from({ length: 2 }, () =>
        request.post('/api/register', {
          data: { email: concurrentEmail, password },
        }),
      ),
    )
    expect(registrations.map((response) => response.status()).sort()).toEqual([
      200, 409,
    ])
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Users').get()?.count,
    ).toBe(2)

    for (const credentials of [
      { email: '', password },
      { email: `${'a'.repeat(242)}@example.test`, password },
      { email, password: '' },
      { email, password: `${maximumPassword}a` },
    ]) {
      const login = await request.post('/api/login', { data: credentials })
      expect(login.status()).toBe(401)
    }
    expect(
      (
        await request.post('/api/login', {
          data: { email, password: maximumPassword },
        })
      ).status(),
    ).toBe(200)
  },
)

async function registerAndSignIn(request: APIRequestContext) {
  const credentials = { email: newAccountEmail(), password }
  const registration = await request.post('/api/register', {
    data: credentials,
  })
  expect(registration.status()).toBe(200)
  const { apiKey } = (await registration.json()) as { apiKey: string }
  expect(apiKey).toMatch(/^relay_/)
  const login = await request.post('/api/login', { data: credentials })
  expect(login.status()).toBe(200)
  return apiKey
}

async function addDestination(
  request: APIRequestContext,
  url: string,
  type = eventType,
) {
  const response = await request.post('/api/destinations', {
    data: { url, eventType: type },
  })
  expect(response.status()).toBe(200)
  return (await response.json()) as CreateDestinationResponse
}

const test = base.extend<{
  subscription: { apiKey: string; destination: CreateDestinationResponse }
}>({
  subscription: async ({ request, relay }, use) => {
    const apiKey = await registerAndSignIn(request)
    const destination = await addDestination(request, relay.sqs.webhookUrl)
    await use({ apiKey, destination })
  },
})

test('drains a backlog without waiting between successful SQS polls', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(204, 204, 204, 204)
  const keys = await Promise.all(
    Array.from({ length: 4 }, () =>
      submitEvent(request, subscription.apiKey, eventType),
    ),
  )
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(4)
  for (const key of keys) {
    expect(relay.delivery(key)).toMatchObject({
      status: DeliveryStatusCode.Delivered,
      totalAttempts: 1,
    })
  }
})

test('backs off after transient SQS polling errors and resets after an empty poll', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.receiveFailures.push(
    { status: 503, code: 'ServiceUnavailable' },
    { status: 400, code: 'RequestThrottled' },
    null,
    { status: 503, code: 'ServiceUnavailable' },
  )

  const pollDelays = () =>
    Array.from(
      relay.output().matchAll(/SQS polling failed\. Retrying in (\d+) ms/g),
      (match) => Number(match[1]),
    )
  await expect.poll(() => pollDelays().length, { timeout: 22_000 }).toBe(3)
  const [first, second, afterEmptyPoll] = pollDelays()
  expect(first).toBeGreaterThanOrEqual(900)
  expect(first).toBeLessThanOrEqual(1_000)
  expect(second).toBeGreaterThanOrEqual(1_800)
  expect(second).toBeLessThanOrEqual(2_000)
  expect(afterEmptyPoll).toBeGreaterThanOrEqual(900)
  expect(afterEmptyPoll).toBeLessThanOrEqual(1_000)

  relay.sqs.webhookStatuses.push(204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  expect(relay.delivery(eventKey)).toMatchObject({
    status: DeliveryStatusCode.Delivered,
    totalAttempts: 1,
  })
})

base(
  'surfaces SQS permission errors without retrying them',
  async ({ relay }) => {
    relay.sqs.receiveFailures.push({
      status: 403,
      code: 'AccessDeniedException',
    })
    await expect
      .poll(relay.output, { timeout: 12_000 })
      .toContain('Application is shutting down')
    expect(relay.output()).toContain('Simulated AccessDeniedException')
    expect(relay.output()).not.toContain('SQS polling failed. Retrying')
  },
)

test('records a webhook redirect without following it', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookRedirect = relay.sqs.webhookUrl
  relay.sqs.webhookStatuses.push(307, 204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)

  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  const delivery = relay.delivery(eventKey)
  expect(delivery).toMatchObject({
    status: DeliveryStatusCode.Failed,
    totalAttempts: 1,
  })
  expect(relay.outcomes(delivery.id)).toEqual([
    expect.stringMatching(/^(TemporaryRedirect|RedirectKeepVerb)$/),
  ])
  expect(relay.sqs.webhookRequests).toHaveLength(1)
  expect(relay.sqs.retryDelays).toEqual([])
})

base.describe('public webhook destinations', () => {
  base.use({ allowLocalDestinations: false })

  base(
    'blocks a saved nonpublic address before sending a webhook',
    async ({ request, relay }) => {
      const apiKey = await registerAndSignIn(request)
      const destination = await addDestination(
        request,
        'https://1.1.1.1/webhook',
      )
      const privateUrl = relay.sqs.webhookUrl.replace('http:', 'https:')
      const rejected = await request.post('/api/destinations', {
        data: { url: privateUrl, eventType },
      })
      expect(rejected.status()).toBe(400)

      // Simulate an existing destination that bypassed validation at creation time.
      relay.db
        .prepare('UPDATE Destinations SET Url = ? WHERE lower(Id) = ?')
        .run(privateUrl, destination.id)
      const eventKey = await submitEvent(request, apiKey, eventType)
      await expect
        .poll(() => relay.sqs.deleted.length, { timeout: 12_000 })
        .toBe(1)
      const delivery = relay.delivery(eventKey)
      expect(delivery).toMatchObject({
        status: DeliveryStatusCode.Failed,
        totalAttempts: 1,
      })
      expect(relay.outcomes(delivery.id)).toEqual([
        'Webhook destination blocked',
      ])
      expect(relay.sqs.webhookRequests).toHaveLength(0)
      expect(relay.sqs.retryDelays).toEqual([])
    },
  )
})

test('retries a webhook failure and acknowledges a duplicate without sending again', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(503, 204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)

  await expect.poll(() => relay.sqs.deleted.length, { timeout: 20_000 }).toBe(1)
  await expect
    .poll(() => relay.delivery(eventKey))
    .toMatchObject({
      status: DeliveryStatusCode.Delivered,
      publishState: 0,
      totalAttempts: 2,
      run: 0,
    })
  expect(relay.outcomes(relay.delivery(eventKey).id)).toEqual([
    'ServiceUnavailable',
    'NoContent',
  ])
  expect(relay.sqs.retryDelays).toEqual([0])
  expect(relay.sqs.published).toHaveLength(1)
  expect(relay.sqs.webhookRequests).toHaveLength(2)
  for (const { body, rawBody, headers } of relay.sqs.webhookRequests) {
    expect(body).toEqual({ orderId: 'ci-order' })
    expect(headers['relay-delivery-id']).toBe(
      relay.delivery(eventKey).id.toLowerCase(),
    )
    expect(headers['relay-delivery-run']).toBe('0')
    const timestamp = headers['relay-timestamp']
    expect(timestamp).toMatch(/^\d+$/)
    const digest = createHmac('sha256', subscription.destination.signingSecret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex')
    expect(headers['relay-signature']).toBe(`sha256=${digest}`)
  }

  relay.sqs.redeliver(relay.sqs.published[0])
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(2)
  expect(relay.sqs.webhookRequests).toHaveLength(2)
  expect(relay.delivery(eventKey).totalAttempts).toBe(2)
})

test('records retry exhaustion and publishes a new run when replayed', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(503, 503, 503, 503, 503, 204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 40_000 }).toBe(1)
  const failed = relay.delivery(eventKey)
  expect(failed).toMatchObject({
    status: DeliveryStatusCode.Failed,
    totalAttempts: 5,
    run: 0,
  })
  expect(relay.sqs.retryDelays).toEqual([0, 30, 120, 600])

  const replay = await request.post(`/api/deliveries/${failed.id}/replay`)
  expect(replay.status()).toBe(202)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(2)
  await expect
    .poll(() => relay.delivery(eventKey))
    .toMatchObject({
      status: DeliveryStatusCode.Delivered,
      publishState: 0,
      totalAttempts: 6,
      run: 1,
    })
  expect(relay.outcomes(failed.id)).toEqual([
    'ServiceUnavailable',
    'ServiceUnavailable',
    'ServiceUnavailable',
    'ServiceUnavailable',
    'ServiceUnavailable',
    'NoContent',
  ])
  expect(
    relay.sqs.published.map(({ Body }) => JSON.parse(Body).DeliveryRun),
  ).toEqual([0, 1])
})

test('leaves a message on the queue after a database failure and processes redelivery', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(503, 204)
  relay.db.exec(
    'CREATE TRIGGER fail_attempt BEFORE INSERT ON DeliveryAttempts ' +
      "BEGIN SELECT RAISE(ABORT, 'simulated database failure'); END",
  )
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)
  await expect
    .poll(relay.output, { timeout: 12_000 })
    .toContain('Leaving it in the queue for redelivery')
  expect(relay.sqs.deleted).toEqual([])
  expect(relay.sqs.retryDelays).toEqual([])
  expect(relay.outcomes(relay.delivery(eventKey).id)).toEqual([])

  relay.db.exec('DROP TRIGGER fail_attempt')
  relay.sqs.expireVisibility()
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  await expect
    .poll(() => relay.delivery(eventKey))
    .toMatchObject({
      status: DeliveryStatusCode.Delivered,
      publishState: 0,
      totalAttempts: 1,
      run: 0,
    })
  expect(relay.outcomes(relay.delivery(eventKey).id)).toEqual(['NoContent'])
})

test('accepts repeated submissions for the same event and rejects a conflicting idempotency key', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)
  const repeat = await sendEvent(
    request,
    subscription.apiKey,
    eventType,
    eventKey,
  )
  expect(repeat.status()).toBe(202)
  const differentPayload = await sendEvent(
    request,
    subscription.apiKey,
    eventType,
    eventKey,
    { orderId: 'different' },
  )
  expect(differentPayload.status()).toBe(409)
  const differentType = await sendEvent(
    request,
    subscription.apiKey,
    'order.cancelled',
    eventKey,
  )
  expect(differentType.status()).toBe(409)

  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  const deliveries = relay.db
    .prepare('SELECT Id FROM Deliveries WHERE IdempotencyKey = ?')
    .all(eventKey)
  expect(deliveries).toHaveLength(1)
  expect(relay.sqs.published).toHaveLength(1)
  expect(relay.sqs.webhookRequests).toHaveLength(1)
})

test('rejects anonymous access and keeps deliveries and destinations scoped to their owner', async ({
  playwright,
  request,
  relay,
  subscription,
}) => {
  const other = await playwright.request.newContext({ baseURL: relay.origin })
  try {
    const anonymous = await other.get('/api/deliveries', { maxRedirects: 0 })
    expect(anonymous.status()).toBe(401)
    const invalidKey = await sendEvent(
      other,
      'invalid-test-key',
      eventType,
      randomUUID(),
    )
    expect(invalidKey.status()).toBe(401)

    relay.sqs.webhookStatuses.push(400)
    const eventKey = await submitEvent(request, subscription.apiKey, eventType)
    await expect
      .poll(() => relay.sqs.deleted.length, { timeout: 12_000 })
      .toBe(1)
    const { id } = relay.delivery(eventKey)
    const { id: destinationId } = subscription.destination
    const ownerView = await request.get(`/api/deliveries/${id}`)
    expect(ownerView.status()).toBe(200)

    await registerAndSignIn(other)
    const [delivery, replay, destination, toggle, archive] = await Promise.all([
      other.get(`/api/deliveries/${id}`),
      other.post(`/api/deliveries/${id}/replay`),
      other.get(`/api/destinations/${destinationId}`),
      other.post(`/api/destinations/${destinationId}/toggle`),
      other.delete(`/api/destinations/${destinationId}`),
    ])
    expect(
      [delivery, replay, destination, toggle, archive].map((response) =>
        response.status(),
      ),
    ).toEqual([404, 404, 404, 404, 404])
    const destinations = await other.get('/api/destinations')
    expect(await destinations.json()).toEqual([])
    expect(relay.sqs.retryDelays).toEqual([])
    expect(relay.delivery(eventKey)).toMatchObject({
      status: DeliveryStatusCode.Failed,
      totalAttempts: 1,
      run: 0,
    })
  } finally {
    await other.dispose()
  }
})

test('routes an event only to active destinations subscribed to its type', async ({
  request,
  relay,
  subscription,
}) => {
  const second = await addDestination(request, relay.sqs.webhookUrl)
  await addDestination(request, relay.sqs.webhookUrl, 'order.cancelled')
  const disabled = await addDestination(request, relay.sqs.webhookUrl)
  const archived = await addDestination(request, relay.sqs.webhookUrl)
  const toggle = await request.post(`/api/destinations/${disabled.id}/toggle`)
  expect(toggle.status()).toBe(200)
  expect(await toggle.json()).toEqual({ isActive: false })
  const archive = await request.delete(`/api/destinations/${archived.id}`)
  expect(archive.status()).toBe(200)

  relay.sqs.webhookStatuses.push(204, 204)
  const eventKey = await submitEvent(request, subscription.apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 16_000 }).toBe(2)
  const deliveries = relay.db
    .prepare(
      'SELECT DestinationId, Status FROM Deliveries WHERE IdempotencyKey = ?',
    )
    .all(eventKey)
  expect(deliveries).toHaveLength(2)
  expect(
    deliveries.map((row) => String(row.DestinationId).toLowerCase()).sort(),
  ).toEqual([subscription.destination.id, second.id].sort())
  expect(deliveries.map((row) => row.Status)).toEqual([
    DeliveryStatusCode.Delivered,
    DeliveryStatusCode.Delivered,
  ])
  expect(relay.sqs.published).toHaveLength(2)
})
