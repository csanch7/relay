import { createHmac, randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import {
  DeliveryStatusCode,
  parseDeliveryHistory,
  parseDeliverySummaries,
} from '../src/api/contracts'
import type { CreateDestinationResponse } from '../src/api/contracts'
import {
  newAccountEmail,
  password,
  seedDestinationCopies,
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

async function verifyDestinationQuota(request: APIRequestContext, url: string) {
  await registerAndSignIn(request)
  const first = await addDestination(request, url)
  for (let i = 0; i < 3; i++) {
    await addDestination(request, url)
  }

  const create = () =>
    request.post('/api/destinations', { data: { url, eventType } })
  const simultaneous = await Promise.all([create(), create()])
  expect(simultaneous.map((response) => response.status()).sort()).toEqual([
    200, 429,
  ])
  const rejected = simultaneous.find((response) => response.status() === 429)!
  expect((await rejected.json()).detail).toContain('5 saved destinations')
  expect(await (await request.get('/api/destinations')).json()).toHaveLength(5)

  expect(
    (await request.post(`/api/destinations/${first.id}/toggle`)).status(),
  ).toBe(200)
  expect((await create()).status()).toBe(429)
  expect((await request.delete(`/api/destinations/${first.id}`)).status()).toBe(
    200,
  )
  expect((await create()).status()).toBe(200)
  expect(await (await request.get('/api/destinations')).json()).toHaveLength(5)
}

base(
  'enforces the saved destination quota and frees archived slots',
  async ({ request, relay }) => {
    await verifyDestinationQuota(request, relay.sqs.webhookUrl)
  },
)

base(
  'searches destinations by URL and event type',
  async ({ request, relay }) => {
    await registerAndSignIn(request)
    const order = await addDestination(request, relay.sqs.webhookUrl)
    const invoice = await addDestination(
      request,
      `${relay.sqs.webhookUrl}?target=receipt`,
      'invoice.paid',
    )
    const archived = await addDestination(
      request,
      relay.sqs.webhookUrl,
      'invoice.paid',
    )
    expect(
      (await request.delete(`/api/destinations/${archived.id}`)).status(),
    ).toBe(200)

    for (const [searchText, expectedIds] of [
      ['  INVOICE  ', [invoice.id]],
      ['RECEIPT', [invoice.id]],
      ['missing', []],
      ['  ', [order.id, invoice.id]],
    ] as const) {
      const response = await request.get('/api/destinations', {
        params: { searchText },
      })
      expect(response.status()).toBe(200)
      const destinations = (await response.json()) as { id: string }[]
      expect(destinations.map(({ id }) => id).sort()).toEqual(
        [...expectedIds].sort(),
      )
    }
  },
)

base(
  'rejects events without matching active destinations and allows retry',
  async ({ request, relay }) => {
    const apiKey = await registerAndSignIn(request)
    const eventKey = randomUUID()
    const send = () => sendEvent(request, apiKey, eventType, eventKey)

    const missing = await send()
    expect(missing.status()).toBe(422)
    expect(await missing.json()).toMatchObject({
      status: 422,
      title: 'No matching destinations',
      detail: `No active destinations match event type '${eventType}'.`,
    })

    await addDestination(request, relay.sqs.webhookUrl, 'order.cancelled')
    const disabled = await addDestination(request, relay.sqs.webhookUrl)
    const archived = await addDestination(request, relay.sqs.webhookUrl)
    expect(
      (await request.post(`/api/destinations/${disabled.id}/toggle`)).status(),
    ).toBe(200)
    expect(
      (await request.delete(`/api/destinations/${archived.id}`)).status(),
    ).toBe(200)

    expect((await send()).status()).toBe(422)
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Deliveries').get()?.count,
    ).toBe(0)
    expect(relay.sqs.published).toHaveLength(0)

    relay.sqs.webhookStatuses.push(204)
    expect(
      (await request.post(`/api/destinations/${disabled.id}/toggle`)).status(),
    ).toBe(200)
    expect((await send()).status()).toBe(202)
    await expect
      .poll(() => relay.sqs.deleted.length, { timeout: 12_000 })
      .toBe(1)

    expect(
      (await request.post(`/api/destinations/${disabled.id}/toggle`)).status(),
    ).toBe(200)
    expect((await send()).status()).toBe(202)
    expect(
      (
        await sendEvent(request, apiKey, eventType, eventKey, {
          orderId: 'different',
        })
      ).status(),
    ).toBe(409)
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Deliveries').get()?.count,
    ).toBe(1)
    expect(relay.sqs.published).toHaveLength(1)
  },
)

base(
  'limits destination URL length and permits duplicate subscriptions',
  async ({ request, relay }) => {
    const apiKey = await registerAndSignIn(request)
    const maximumUrl = relay.sqs.webhookUrl.padEnd(2048, 'a')
    const oversized = await request.post('/api/destinations', {
      data: { url: `${maximumUrl}a`, eventType },
    })
    expect(oversized.status()).toBe(400)
    expect((await oversized.json()).errors.url).toEqual([
      'The endpoint URL must be 2,048 characters or fewer.',
    ])
    await addDestination(request, maximumUrl)
    await addDestination(request, maximumUrl)
    const eventKey = await submitEvent(request, apiKey, eventType)
    expect(
      relay.db
        .prepare(
          'SELECT COUNT(*) AS count FROM Deliveries WHERE IdempotencyKey = ?',
        )
        .get(eventKey)?.count,
    ).toBe(2)
  },
)

base(
  'validates idempotency keys and JSON event payload limits',
  async ({ request, relay }) => {
    const apiKey = await registerAndSignIn(request)
    await addDestination(request, relay.sqs.webhookUrl)

    for (const key of ['', 'with spaces', 'a'.repeat(129)]) {
      const response = await sendEvent(request, apiKey, eventType, key)
      expect(response.status()).toBe(400)
    }
    const noKey = await request.post('/api/events', {
      headers: { Authorization: `Bearer ${apiKey}` },
      data: { type: eventType, data: {} },
    })
    expect(noKey.status()).toBe(400)

    for (const data of [null, [], 'text', 4]) {
      const response = await request.post('/api/events', {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Idempotency-Key': randomUUID(),
        },
        data: { type: eventType, data },
      })
      expect(response.status()).toBe(400)
      expect((await response.json()).errors.data).toEqual([
        'Event data must be a JSON object.',
      ])
    }

    const maxValueLength = 64 * 1024 - JSON.stringify({ orderId: '' }).length
    for (const orderId of [
      'a'.repeat(maxValueLength + 1),
      'é'.repeat(12_000),
      'a'.repeat(256 * 1024),
    ]) {
      const response = await sendEvent(
        request,
        apiKey,
        eventType,
        randomUUID(),
        { orderId },
      )
      expect(response.status()).toBe(413)
    }
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Deliveries').get()?.count,
    ).toBe(0)

    const key = 'a'.repeat(128)
    const valid = await sendEvent(request, apiKey, eventType, key, {
      orderId: 'a'.repeat(maxValueLength),
    })
    expect(valid.status()).toBe(202)
    expect(
      relay.db
        .prepare(
          'SELECT COUNT(*) AS count FROM Deliveries WHERE IdempotencyKey = ?',
        )
        .get(key)?.count,
    ).toBe(1)
  },
)

base(
  'applies the same event type rules to destinations and events',
  async ({ request, relay }) => {
    const apiKey = await registerAndSignIn(request)
    const invalidTypes = [
      '',
      'order',
      'Order.Created',
      'order..created',
      'order.',
      '.order',
      'order.created ',
      'order.created!',
      `order.${'a'.repeat(123)}`,
    ]
    const validationMessage =
      'Use at least two dot-separated segments, with lowercase letters, numbers, underscores or hyphens, up to 128 characters.'

    for (const type of invalidTypes) {
      const destination = await request.post('/api/destinations', {
        data: { url: relay.sqs.webhookUrl, eventType: type },
      })
      expect(destination.status()).toBe(400)
      expect((await destination.json()).errors.eventType).toEqual([
        validationMessage,
      ])

      const event = await sendEvent(request, apiKey, type, randomUUID())
      expect(event.status()).toBe(400)
      expect((await event.json()).errors.type).toEqual([validationMessage])
    }
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Destinations').get()
        ?.count,
    ).toBe(0)
    expect(
      relay.db.prepare('SELECT COUNT(*) AS count FROM Deliveries').get()?.count,
    ).toBe(0)

    for (const type of [
      'order.created',
      'user.password_reset.v2-0',
      `order.${'a'.repeat(122)}`,
    ]) {
      await addDestination(request, relay.sqs.webhookUrl, type)
      const eventKey = await submitEvent(request, apiKey, type)
      expect(
        relay.db
          .prepare('SELECT EventType FROM Deliveries WHERE IdempotencyKey = ?')
          .get(eventKey)?.EventType,
      ).toBe(type)
    }
  },
)

const test = base.extend<{
  subscription: { apiKey: string; destination: CreateDestinationResponse }
}>({
  subscription: async ({ request, relay }, use) => {
    const apiKey = await registerAndSignIn(request)
    const destination = await addDestination(request, relay.sqs.webhookUrl)
    await use({ apiKey, destination })
  },
})

test('uses the queue wait time and polls again immediately after an empty receive', async ({
  relay,
}) => {
  await expect
    .poll(() => relay.sqs.receiveWaitTimes.length, { timeout: 2_000 })
    .toBeGreaterThanOrEqual(2)
  expect(relay.sqs.receiveWaitTimes.every((value) => value === undefined)).toBe(
    true,
  )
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

test('leaves a message on the queue after a database failure and reclaims it after the lease expires', async ({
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
  relay.db
    .prepare(
      'UPDATE Deliveries SET AttemptClaimExpiresAtUtc = ? WHERE IdempotencyKey = ?',
    )
    .run('2000-01-01 00:00:00', eventKey)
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

async function verifyParallelSqsDeliveries(
  request: APIRequestContext,
  sqs: import('./sqs-stub').SqsStub,
) {
  const apiKey = await registerAndSignIn(request)
  await addDestination(request, `${sqs.webhookUrl}?speed=slow`, 'test.slow')
  await addDestination(request, sqs.webhookUrl, 'test.fast')
  let releaseSlow!: () => void
  const slowResponse = new Promise<void>((resolve) => {
    releaseSlow = resolve
  })
  sqs.beforeWebhookResponse = async (url) => {
    if (url.endsWith('?speed=slow')) await slowResponse
  }
  sqs.webhookStatuses.push(204, 204)

  try {
    await submitEvent(request, apiKey, 'test.slow')
    await expect.poll(() => sqs.webhookRequests.length).toBe(1)
    const slowMessage = sqs.published[0]
    sqs.redeliver(slowMessage)

    await submitEvent(request, apiKey, 'test.fast')
    await expect.poll(() => sqs.deleted.length).toBe(1)
    expect(sqs.deleted[0].MessageId).toBe(sqs.published[1].MessageId)
    expect(sqs.webhookRequests).toHaveLength(2)
  } finally {
    releaseSlow()
  }

  await expect.poll(() => sqs.deleted.length).toBe(2)
  // The other receipt becomes visible again after the original safely completes.
  sqs.expireVisibility()
  await expect.poll(() => sqs.deleted.length).toBe(3)
  expect(sqs.webhookRequests).toHaveLength(2)
}

base(
  'delivers to a fast SQS destination while a slow attempt holds its claim',
  async ({ request, relay }) => {
    await verifyParallelSqsDeliveries(request, relay.sqs)
  },
)

base.describe('PostgreSQL delivery claims', () => {
  base.use({ postgresDatabaseUrl: process.env.RELAY_TEST_POSTGRES_URL })
  base.skip(
    !process.env.RELAY_TEST_POSTGRES_URL,
    'Requires a PostgreSQL test database',
  )

  base(
    'shares two SQS slots without sending an in-flight duplicate',
    async ({ request, relayApp }) => {
      await verifyParallelSqsDeliveries(request, relayApp.sqs)
    },
  )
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

base(
  'resets delivery quotas at UTC day and month boundaries before charging new deliveries',
  async ({ request, relay }) => {
    const apiKey = await registerAndSignIn(request)
    await addDestination(request, relay.sqs.webhookUrl)
    await addDestination(request, relay.sqs.webhookUrl)

    const today = new Date().toISOString().slice(0, 10)
    const monthStart = `${today.slice(0, 7)}-01`
    const previousDay = new Date(Date.parse(today) - 86_400_000)
      .toISOString()
      .slice(0, 10)
    const previousMonth = new Date(Date.parse(monthStart) - 86_400_000)
      .toISOString()
      .slice(0, 10)
    const setUsage = relay.db.prepare(
      'UPDATE Users SET DailyWebhookDeliveries = ?, DailyResetTime = ?, ' +
        'MonthlyWebhookDeliveries = ?, MonthlyResetTime = ?',
    )
    const usage = () =>
      relay.db
        .prepare(
          'SELECT DailyWebhookDeliveries AS daily, MonthlyWebhookDeliveries AS monthly, ' +
            'substr(DailyResetTime, 1, 10) AS day, substr(MonthlyResetTime, 1, 10) AS month FROM Users',
        )
        .get()

    setUsage.run(15, previousDay, 20, monthStart)
    const beforeReset = await request.get('/api/deliveries/stats')
    expect(beforeReset.status()).toBe(200)
    expect(await beforeReset.json()).toMatchObject({
      dailyDeliveryLimit: 200,
      dailyDeliveriesRemaining: 200,
      monthlyDeliveryLimit: 5000,
      monthlyDeliveriesRemaining: 4980,
    })
    expect(usage()).toMatchObject({ daily: 15, monthly: 20 })
    const eventKey = await submitEvent(request, apiKey, eventType)
    expect(usage()).toMatchObject({
      daily: 2,
      monthly: 22,
      day: today,
      month: monthStart,
    })

    expect(
      (await sendEvent(request, apiKey, eventType, eventKey)).status(),
    ).toBe(202)
    expect(usage()).toMatchObject({ daily: 2, monthly: 22 })
    const afterSubmission = await request.get('/api/deliveries/stats')
    expect(await afterSubmission.json()).toMatchObject({
      dailyDeliveriesRemaining: 198,
      monthlyDeliveriesRemaining: 4978,
    })

    setUsage.run(200, previousDay, 5000, previousMonth)
    const afterReset = await request.get('/api/deliveries/stats')
    expect(await afterReset.json()).toMatchObject({
      dailyDeliveriesRemaining: 200,
      monthlyDeliveriesRemaining: 5000,
    })
    await submitEvent(request, apiKey, eventType)
    expect(usage()).toMatchObject({
      daily: 2,
      monthly: 2,
      day: today,
      month: monthStart,
    })

    setUsage.run(199, today, 2, monthStart)
    expect(
      (await sendEvent(request, apiKey, eventType, randomUUID())).status(),
    ).toBe(429)
    expect(usage()).toMatchObject({ daily: 199, monthly: 2 })

    setUsage.run(2, today, 4999, monthStart)
    expect(
      (await sendEvent(request, apiKey, eventType, randomUUID())).status(),
    ).toBe(429)
    expect(usage()).toMatchObject({ daily: 2, monthly: 4999 })
  },
)

base.describe('PostgreSQL idempotency', () => {
  base.use({ postgresDatabaseUrl: process.env.RELAY_TEST_POSTGRES_URL })
  base.skip(
    !process.env.RELAY_TEST_POSTGRES_URL,
    'Requires a PostgreSQL test database',
  )

  base(
    'serializes concurrent submissions for the same idempotency key',
    async ({ request, relayApp }) => {
      const apiKey = await registerAndSignIn(request)
      await addDestination(request, relayApp.sqs.webhookUrl)
      await addDestination(request, relayApp.sqs.webhookUrl)
      await addDestination(request, relayApp.sqs.webhookUrl, 'invoice.paid')
      relayApp.sqs.webhookStatuses.push(204, 204, 204, 204)

      const eventKey = randomUUID()
      const identical = await Promise.all(
        Array.from({ length: 10 }, () =>
          sendEvent(request, apiKey, eventType, eventKey),
        ),
      )
      expect(identical.map((response) => response.status())).toEqual(
        Array(10).fill(202),
      )
      expect(
        (
          await sendEvent(request, apiKey, eventType, eventKey, {
            orderId: 'changed',
          })
        ).status(),
      ).toBe(409)

      const conflictKey = randomUUID()
      const conflicting = await Promise.all([
        sendEvent(request, apiKey, eventType, conflictKey),
        sendEvent(request, apiKey, 'invoice.paid', conflictKey),
      ])
      expect(conflicting.map((response) => response.status()).sort()).toEqual([
        202, 409,
      ])
      const expectedSecondDeliveries = conflicting[0].status() === 202 ? 2 : 1
      const expectedTotal = 2 + expectedSecondDeliveries

      await expect
        .poll(() => relayApp.sqs.deleted.length, { timeout: 12_000 })
        .toBe(expectedTotal)
      expect(relayApp.sqs.published).toHaveLength(expectedTotal)
      expect(relayApp.sqs.webhookRequests).toHaveLength(expectedTotal)

      const response = await request.get('/api/deliveries')
      expect(response.status()).toBe(200)
      const { deliveries } = (await response.json()) as {
        deliveries: { idempotencyKey: string }[]
      }
      expect(
        deliveries.filter((delivery) => delivery.idempotencyKey === eventKey),
      ).toHaveLength(2)
      expect(
        deliveries.filter(
          (delivery) => delivery.idempotencyKey === conflictKey,
        ),
      ).toHaveLength(expectedSecondDeliveries)
      expect(deliveries).toHaveLength(expectedTotal)
    },
  )
})

base.describe('PostgreSQL quota enforcement', () => {
  base.use({ postgresDatabaseUrl: process.env.RELAY_TEST_POSTGRES_URL })
  base.skip(
    !process.env.RELAY_TEST_POSTGRES_URL,
    'Requires a PostgreSQL test database',
  )

  base(
    'rejects concurrent destination creation beyond the account limit',
    async ({ request, relayApp }) => {
      await verifyDestinationQuota(request, relayApp.sqs.webhookUrl)
    },
  )

  base(
    'only accepts one concurrent submission when one event fits the daily quota',
    async ({ request, relayApp }) => {
      const apiKey = await registerAndSignIn(request)
      for (let i = 0; i < 5; i++) {
        await addDestination(request, relayApp.sqs.webhookUrl)
      }
      relayApp.sqs.webhookStatuses.push(...Array(200).fill(204))

      for (let batch = 0; batch < 3; batch++) {
        if (batch > 0) {
          await new Promise((resolve) => setTimeout(resolve, 13_100))
        }
        const submitted = await Promise.all(
          Array.from({ length: 13 }, () =>
            sendEvent(request, apiKey, eventType, randomUUID()),
          ),
        )
        expect(submitted.map((response) => response.status())).toEqual(
          Array(13).fill(202),
        )
        await expect
          .poll(() => relayApp.sqs.deleted.length, { timeout: 12_000 })
          .toBe((batch + 1) * 65)
      }

      const submitted = await Promise.all([
        sendEvent(request, apiKey, eventType, randomUUID()),
        sendEvent(request, apiKey, eventType, randomUUID()),
      ])
      expect(submitted.map((response) => response.status()).sort()).toEqual([
        202, 429,
      ])
      const rejected = submitted.find((response) => response.status() === 429)!
      expect((await rejected.json()).detail).toContain('daily delivery limit')
      await expect
        .poll(() => relayApp.sqs.deleted.length, { timeout: 12_000 })
        .toBe(200)
      expect(relayApp.sqs.webhookRequests).toHaveLength(200)
    },
  )
})

test('charges manual replays against delivery quotas', async ({
  request,
  relay,
  subscription,
}) => {
  relay.sqs.webhookStatuses.push(400)
  const key = await submitEvent(request, subscription.apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  const failed = relay.delivery(key)
  const replay = () => request.post(`/api/deliveries/${failed.id}/replay`)
  const setUsage = relay.db.prepare(
    'UPDATE Users SET DailyWebhookDeliveries = ?, MonthlyWebhookDeliveries = ?',
  )
  const usage = () =>
    relay.db
      .prepare(
        'SELECT DailyWebhookDeliveries AS daily, MonthlyWebhookDeliveries AS monthly FROM Users',
      )
      .get()

  setUsage.run(200, 1)
  const dailyLimit = await replay()
  expect(dailyLimit.status()).toBe(429)
  expect((await dailyLimit.json()).detail).toContain('daily delivery limit')
  expect(usage()).toMatchObject({ daily: 200, monthly: 1 })

  setUsage.run(1, 5000)
  const monthlyLimit = await replay()
  expect(monthlyLimit.status()).toBe(429)
  expect((await monthlyLimit.json()).detail).toContain('monthly delivery limit')
  expect(usage()).toMatchObject({ daily: 1, monthly: 5000 })
  expect(relay.delivery(key)).toMatchObject({
    status: DeliveryStatusCode.Failed,
    run: 0,
  })

  setUsage.run(199, 4999)
  const seedPending = relay.db.prepare(
    'INSERT INTO Deliveries (Id, UserId, IdempotencyKey, EventType, Payload, CreatedAt, DestinationId, Status, PublishState, DeliveryRun, AttemptInFlight, TotalAttempts, AttemptsInCurrentRun) ' +
      'SELECT ?, UserId, ?, EventType, Payload, CreatedAt, DestinationId, 2, 0, 0, 0, 0, 0 FROM Deliveries WHERE Id = ?',
  )
  for (let i = 0; i < 100; i++) {
    seedPending.run(
      randomUUID().toUpperCase(),
      `pending-${i}`,
      failed.id.toUpperCase(),
    )
  }
  const pendingLimit = await replay()
  expect(pendingLimit.status()).toBe(429)
  expect((await pendingLimit.json()).detail).toContain('pending delivery limit')
  expect(usage()).toMatchObject({ daily: 199, monthly: 4999 })
  relay.db.exec("DELETE FROM Deliveries WHERE IdempotencyKey LIKE 'pending-%'")

  relay.sqs.webhookStatuses.push(204)
  const simultaneous = await Promise.all([replay(), replay()])
  expect(simultaneous.map((response) => response.status()).sort()).toEqual([
    202, 409,
  ])
  expect(usage()).toMatchObject({ daily: 200, monthly: 5000 })
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(2)
  expect(relay.delivery(key)).toMatchObject({
    status: DeliveryStatusCode.Delivered,
    run: 1,
  })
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
    const removedDestinationView = await request.get(`/api/destinations/${destinationId}`)
    expect(removedDestinationView.status()).toBe(404)

    await registerAndSignIn(other)
    const [delivery, replay, toggle, archive] = await Promise.all([
      other.get(`/api/deliveries/${id}`),
      other.post(`/api/deliveries/${id}/replay`),
      other.post(`/api/destinations/${destinationId}/toggle`),
      other.delete(`/api/destinations/${destinationId}`),
    ])
    expect(
      [delivery, replay, toggle, archive].map((response) =>
        response.status(),
      ),
    ).toEqual([404, 404, 404, 404])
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

test('paginates deliveries with identical creation timestamps', async ({
  request,
  relay,
  subscription,
}) => {
  seedDestinationCopies(
    relay,
    subscription.destination.id,
    Array.from({ length: 16 }, () => ({
      url: relay.sqs.webhookUrl,
      eventType,
    })),
  )
  relay.sqs.webhookStatuses.push(...Array<number>(17).fill(400))
  await submitEvent(request, subscription.apiKey, eventType)

  const first = await request.get('/api/deliveries')
  expect(first.status()).toBe(200)
  const deliveries = parseDeliveryHistory(await first.json())
  expect(deliveries).toHaveLength(16)
  expect(new Set(deliveries.map((delivery) => delivery.createdAt)).size).toBe(1)

  const cursor = deliveries[14]
  const second = await request.get('/api/deliveries', {
    params: { dateCursor: cursor.createdAt, cursorId: cursor.id },
  })
  expect(second.status()).toBe(200)
  const remaining = parseDeliveryHistory(await second.json())
  expect(remaining).toHaveLength(2)
  expect(remaining[0].id).toBe(deliveries[15].id)
  expect(
    new Set([...deliveries.slice(0, 15), ...remaining].map((item) => item.id))
      .size,
  ).toBe(17)

  const recent = await request.get('/api/deliveries/recent')
  expect(recent.ok()).toBe(true)
  expect(
    parseDeliverySummaries(await recent.json()).map((item) => item.id),
  ).toEqual(deliveries.map((item) => item.id))
  const recentNext = await request.get('/api/deliveries/recent', {
    params: { dateCursor: cursor.createdAt, cursorId: cursor.id },
  })
  expect(recentNext.ok()).toBe(true)
  expect(
    parseDeliverySummaries(await recentNext.json()).map((item) => item.id),
  ).toEqual(remaining.map((item) => item.id))

  await expect
    .poll(() => relay.sqs.deleted.length, { timeout: 20_000 })
    .toBe(17)
  const failed = await request.get('/api/deliveries', {
    params: { status: DeliveryStatusCode.Failed, pageSize: 6 },
  })
  expect(failed.ok()).toBe(true)
  const failedPage = parseDeliveryHistory(await failed.json())
  expect(failedPage.map((item) => item.id)).toEqual(
    deliveries.slice(0, 6).map((item) => item.id),
  )
  expect(
    failedPage.every((item) => item.canReplay && item.deliveredAt === null),
  ).toBe(true)
  const failedCursor = failedPage[4]
  const failedNext = await request.get('/api/deliveries', {
    params: {
      status: DeliveryStatusCode.Failed,
      pageSize: 6,
      dateCursor: failedCursor.createdAt,
      cursorId: failedCursor.id,
    },
  })
  expect(failedNext.ok()).toBe(true)
  expect(
    parseDeliverySummaries(await failedNext.json()).map((item) => item.id),
  ).toEqual(deliveries.slice(5, 11).map((item) => item.id))

  expect(
    (
      await request.delete(`/api/destinations/${subscription.destination.id}`)
    ).status(),
  ).toBe(200)
  const allFailed = await request.get('/api/deliveries', {
    params: { status: DeliveryStatusCode.Failed, pageSize: 17 },
  })
  const allFailedItems = parseDeliveryHistory(await allFailed.json())
  expect(allFailedItems).toHaveLength(17)
  expect(allFailedItems.filter((item) => !item.canReplay)).toHaveLength(1)

  const inProgress = await request.get('/api/deliveries', {
    params: { status: DeliveryStatusCode.InProgress, pageSize: 6 },
  })
  expect(inProgress.status()).toBe(200)
  expect(parseDeliveryHistory(await inProgress.json())).toEqual([])
})
