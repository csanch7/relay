import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, test as base } from '@playwright/test'
import type { APIRequestContext } from '@playwright/test'
import { SqsStub } from './sqs-stub'

const backend = resolve(import.meta.dirname, '../../backend')
const assembly = join(backend, 'bin/Release/net10.0/Relay.dll')
const webroot = resolve(import.meta.dirname, '../dist')

interface Delivery {
  id: string
  status: number
  publishState: number
  totalAttempts: number
  run: number
}

interface RelayAppFixture {
  origin: string
  sqs: SqsStub
  output: () => string
  databasePath: string
}

export interface RelayFixture extends RelayAppFixture {
  db: DatabaseSync
  delivery: (eventKey: string) => Delivery
  outcomes: (deliveryId: string) => string[]
}

const stop = async (app: ChildProcess) => {
  if (!app.pid || app.exitCode !== null || app.signalCode !== null) return
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => app.kill('SIGKILL'), 5_000)
    app.once('close', () => {
      clearTimeout(timeout)
      resolve()
    })
    app.kill('SIGTERM')
  })
}

export const test = base.extend<{
  relayApp: RelayAppFixture
  relay: RelayFixture
  onRender: boolean
  allowLocalDestinations: boolean
  postgresDatabaseUrl: string | undefined
}>({
  onRender: [false, { option: true }],
  allowLocalDestinations: [true, { option: true }],
  postgresDatabaseUrl: [undefined, { option: true }],
  relayApp: async (
    { onRender, allowLocalDestinations, postgresDatabaseUrl },
    use,
    testInfo,
  ) => {
    if (!existsSync(assembly))
      throw new Error(
        'Run dotnet build Relay.slnx --configuration Release first.',
      )
    const temp = await mkdtemp(join(tmpdir(), 'relay-playwright-'))
    const sqs = new SqsStub()
    const database = join(temp, 'relay.db')
    let app: ChildProcess | undefined
    let output = ''
    try {
      await sqs.start()
      const inherited = Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('AWS_')),
      )
      app = spawn('dotnet', [assembly], {
        cwd: backend,
        env: {
          ...inherited,
          ASPNETCORE_ENVIRONMENT: 'Development',
          ASPNETCORE_URLS: 'http://127.0.0.1:0',
          ASPNETCORE_WEBROOT: webroot,
          AWS_ACCESS_KEY_ID: 'test',
          AWS_ENDPOINT_URL_SQS: sqs.origin,
          AWS_MAX_ATTEMPTS: '1',
          AWS_REGION: 'us-east-2',
          AWS_SECRET_ACCESS_KEY: 'test',
          ConnectionStrings__RelayDatabase: `Data Source=${database}`,
          Database__ApplyMigrations: 'true',
          Database__SeedDemoData: 'false',
          DataProtection__KeyDirectory: join(temp, 'keys'),
          DOTNET_ENVIRONMENT: 'Development',
          ENVIRONMENT_TYPE: postgresDatabaseUrl ? 'prod' : 'dev',
          DATABASE_URL: postgresDatabaseUrl ?? '',
          RELAY_QUEUE_PROVIDER: 'sqs',
          RELAY_SQS_QUEUE_URL: sqs.queueUrl,
          RENDER: String(onRender),
          Webhooks__AllowLocalDestinations: String(allowLocalDestinations),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const record = (chunk: Buffer) => {
        output = (output + chunk.toString()).slice(-30_000)
      }
      app.stdout?.on('data', record)
      app.stderr?.on('data', record)
      app.on('error', (error) => {
        output += error.message
      })
      const address = () =>
        output.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
      await expect
        .poll(address, { message: 'Relay startup', timeout: 15_000 })
        .toBeTruthy()

      await use({
        origin: address()!,
        sqs,
        output: () => output,
        databasePath: database,
      })
    } finally {
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach('Relay logs', {
          body: output,
          contentType: 'text/plain',
        })
      }
      if (app) await stop(app)
      await sqs.stop()
      await rm(temp, { recursive: true, force: true })
    }
  },
  relay: async ({ relayApp }, use) => {
    const connection = new DatabaseSync(relayApp.databasePath)
    try {
      connection.exec('PRAGMA busy_timeout = 5000')
      await use({
        ...relayApp,
        db: connection,
        delivery: (eventKey) => {
          const row = connection
            .prepare(
              'SELECT Id AS id, Status AS status, PublishState AS publishState, ' +
                'TotalAttempts AS totalAttempts, DeliveryRun AS run FROM Deliveries WHERE IdempotencyKey = ?',
            )
            .get(eventKey)
          if (!row) throw new Error(`Delivery not found for event ${eventKey}.`)
          return row as unknown as Delivery
        },
        outcomes: (deliveryId) =>
          connection
            .prepare(
              'SELECT Outcome AS outcome FROM DeliveryAttempts WHERE DeliveryId = ? ORDER BY AttemptNumber',
            )
            .all(deliveryId)
            .map((row) => String(row.outcome)),
      })
    } finally {
      connection.close()
    }
  },
  baseURL: async ({ relayApp }, use) => {
    await use(relayApp.origin)
  },
})

export const password = 'RelayIntegration!2026'

export function newAccountEmail() {
  return `relay-${randomUUID()}@example.test`
}

// Model accounts created before the destination quota existed for pagination tests.
export function seedDestinationCopies(
  relay: RelayFixture,
  sourceId: string,
  destinations: { url: string; eventType: string }[],
) {
  const insert = relay.db.prepare(
    'INSERT INTO Destinations (Id, UserId, Url, EventType, EncryptedSigningSecret, IsActive) ' +
      'SELECT ?, UserId, ?, ?, EncryptedSigningSecret, IsActive FROM Destinations WHERE Id = ?',
  )
  for (const destination of destinations) {
    expect(
      insert.run(
        randomUUID().toUpperCase(),
        destination.url,
        destination.eventType,
        sourceId.toUpperCase(),
      ).changes,
    ).toBe(1)
  }
}

export function sendEvent(
  request: APIRequestContext,
  apiKey: string,
  eventType: string,
  eventKey: string,
  data = { orderId: 'ci-order' },
) {
  return request.post('/api/events', {
    headers: { Authorization: `Bearer ${apiKey}`, 'Idempotency-Key': eventKey },
    data: { type: eventType, data },
  })
}

export async function submitEvent(
  request: APIRequestContext,
  apiKey: string,
  eventType: string,
) {
  const eventKey = randomUUID()
  const response = await sendEvent(request, apiKey, eventType, eventKey)
  expect(response.status()).toBe(202)
  return eventKey
}
