import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const runId = randomUUID().slice(0, 12)
const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-2'
const profile = process.env.AWS_PROFILE
const queueName = `relay-bench-${runId}`
const password = 'RelayBenchmark!2026'
const burstAccounts = 4
const eventsPerAccount = 12
const burstIntervalMs = 75
const idleSamples = 15
const idleGapMs = 1200
const rounds = 3
const slowDelayMs = 12_000
const rabbitLoad = process.argv.includes('--rabbitmq-3000')
const sqsLoad = process.argv.includes('--sqs-3000')
const loadBenchmark = rabbitLoad || sqsLoad
const loadAccounts = 15
const loadEventsPerAccount = 200
const loadBurstSize = 10
const loadBurstIntervalMs = 10_100
const duplicateObservationMs = 10_000

const command = (file, args) =>
  execFileSync(file, args, { cwd: root, encoding: 'utf8', timeout: 120_000 }).trim()
const docker = (...args) => command('docker', args)
const aws = (...args) =>
  command('aws', [...(profile ? ['--profile', profile] : []), '--region', region, '--no-cli-pager', ...args])

async function until(check, description, timeout = 30_000) {
  const deadline = performance.now() + timeout
  while (performance.now() < deadline) {
    const value = await check()
    if (value) return value
    await sleep(20)
  }
  throw new Error(`Timed out waiting for ${description}`)
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const percentile = (fraction) => +sorted[Math.ceil(sorted.length * fraction) - 1].toFixed(1)
  return sorted.length ? { samples: sorted.length, p50: percentile(0.5), p95: percentile(0.95) } : { samples: 0 }
}

async function stopApp(app) {
  if (!app.pid || app.exitCode !== null || app.signalCode !== null) return
  app.kill('SIGTERM')
  const exited = new Promise((resolve) => app.once('exit', resolve))
  await Promise.race([exited, sleep(5000, undefined, { ref: false })])
  if (app.exitCode === null && app.signalCode === null) {
    app.kill('SIGKILL')
    await exited
  }
}

async function runProvider(provider, env) {
  const attempts = new Map()
  let logs = ''
  let errorLogs = ''
  let origin
  const receiver = createServer(async (request, response) => {
    try {
      const chunks = await Array.fromAsync(request)
      const { id, slow } = JSON.parse(Buffer.concat(chunks))
      const receipt = attempts.get(id)
      if (!receipt) {
        response.writeHead(400).end()
        return
      }
      receipt.count++
      receipt.arrivedAt ??= performance.now()
      if (slow) await sleep(slowDelayMs)
      receipt.respondedAt ??= performance.now()
      response.writeHead(204).end()
    } catch {
      response.writeHead(400).end()
    }
  })
  await new Promise((resolve, reject) => {
    receiver.once('error', reject)
    receiver.listen(0, '127.0.0.1', resolve)
  })
  const receiverUrl = `http://127.0.0.1:${receiver.address().port}/webhook`
  let app
  let limited = 0
  let accepted = 0
  const limitReasons = {}

  async function startApp() {
    logs = ''
    errorLogs = ''
    app = spawn('dotnet', ['backend/bin/Release/net10.0/Relay.dll'], {
      cwd: root,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    for (const stream of [app.stdout, app.stderr]) {
      stream.on('data', (chunk) => {
        logs = (logs + chunk).slice(-24_000)
        if (/fail:|warn:|Exception/.test(chunk.toString())) {
          errorLogs = (errorLogs + chunk).slice(-24_000)
        }
      })
    }
    const appError = new Promise((_, reject) => app.once('error', reject))
    origin = await Promise.race([
      appError,
      until(() => {
        if (app.exitCode !== null) throw new Error('Relay exited during startup')
        return logs.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
      }, 'Relay startup'),
    ])
  }

  function post(path, data, headers = {}) {
    return fetch(origin + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(15_000),
    })
  }

  async function register(index) {
    const credentials = { email: `bench-${index}@example.test`, password }
    const registration = await post('/api/register', credentials)
    if (!registration.ok) throw new Error(`Registration returned ${registration.status}`)
    const { apiKey } = await registration.json()
    const login = await post('/api/login', credentials)
    if (!login.ok) throw new Error(`Sign-in returned ${login.status}`)
    const cookie = login.headers.get('set-cookie')?.split(';')[0]
    const destination = await post('/api/destinations', { url: receiverUrl, eventType: 'bench.delivery' }, { Cookie: cookie })
    if (!destination.ok) throw new Error(`Destination creation returned ${destination.status}`)
    return apiKey
  }

  async function submit(apiKey, slow = false) {
    const id = randomUUID()
    const receipt = { id, count: 0, submittedAt: performance.now() }
    attempts.set(id, receipt)
    const response = await post('/api/events', { type: 'bench.delivery', data: { id, slow } }, {
      Authorization: `Bearer ${apiKey}`,
      'Idempotency-Key': id,
    })
    if (response.status === 429) {
      limited++
      const reason = (await response.json().catch(() => ({}))).detail ?? 'Submission rate limit'
      limitReasons[reason] = (limitReasons[reason] ?? 0) + 1
      attempts.delete(id)
      return null
    }
    if (response.status !== 202) throw new Error(`Event submission returned ${response.status}`)
    accepted++
    return receipt
  }

  const pickupMs = (receipt) => receipt.arrivedAt - receipt.submittedAt
  async function waitForReceipts(receipts) {
    let nextUpdate = performance.now() + 10_000
    let received = 0
    try {
      await until(() => {
        received = receipts.filter((receipt) => receipt.respondedAt).length
        if (loadBenchmark && performance.now() >= nextUpdate && received < receipts.length) {
          console.error(`${provider}: waiting for wave deliveries (${received}/${receipts.length} received)`)
          nextUpdate = performance.now() + 10_000
        }
        return received === receipts.length
      }, 'accepted deliveries to reach the receiver', loadBenchmark ? 180_000 : 30_000)
    } catch (error) {
      throw new Error(`${error.message} (${received}/${receipts.length} received)`)
    }
  }
  const duplicateReceipts = (receipts) =>
    receipts.reduce((total, receipt) => total + Math.max(0, receipt.count - 1), 0)

  async function submitBurst(keys, count, start) {
    const submitted = await Promise.all(keys.map(async (key) => {
      const receipts = []
      for (let event = 0; event < count; event++) {
        await sleep(Math.max(0, start + event * burstIntervalMs - performance.now()))
        const receipt = await submit(key)
        if (receipt) receipts.push(receipt)
      }
      return receipts
    }))
    return submitted.flat()
  }

  async function runLoadBenchmark() {
    const keys = []
    for (let index = 0; index < loadAccounts; index++) {
      // Registration allows five sign-ups per IP per process. Reset that window only during setup.
      if (index > 0 && index % 5 === 0) {
        await stopApp(app)
        await startApp()
      }
      keys.push(await register(index))
    }
    console.error(`${provider}: ${keys.length} accounts ready`)

    const deliveries = []
    const waveCount = loadEventsPerAccount / loadBurstSize
    const startedAt = performance.now()
    for (let wave = 0; wave < waveCount; wave++) {
      await sleep(Math.max(0, startedAt + wave * loadBurstIntervalMs - performance.now()))
      const receipts = await submitBurst(keys, loadBurstSize, performance.now())
      deliveries.push(...receipts)
      const received = deliveries.filter((receipt) => receipt.respondedAt).length
      console.error(`${provider}: wave ${wave + 1}/${waveCount}, ${deliveries.length} accepted, ${received} received, ${limited} rate limited`)
    }

    await waitForReceipts(deliveries)
    const elapsedMs = Math.max(...deliveries.map((receipt) => receipt.respondedAt)) - startedAt
    await sleep(duplicateObservationMs)
    if (deliveries.length !== loadAccounts * loadEventsPerAccount) process.exitCode = 1
    return {
      provider,
      accepted,
      limited,
      limitReasons,
      duplicateReceipts: duplicateReceipts(deliveries),
      pickupMs: stats(deliveries.map(pickupMs)),
      elapsedSeconds: +(elapsedMs / 1000).toFixed(2),
    }
  }

  try {
    await startApp()
    if (loadBenchmark) return await runLoadBenchmark()
    const probeKey = await register(0)
    const burstKeys = []
    for (let i = 1; i <= burstAccounts; i++) burstKeys.push(await register(i))
    const warmup = await submit(probeKey)
    if (!warmup) throw new Error('Warm-up was rate limited')
    await waitForReceipts([warmup])
    process.stderr.write(`${provider}: warm-up delivered\n`)

    const idle = []
    for (let i = 0; i < idleSamples; i++) {
      await sleep(idleGapMs)
      const receipt = await submit(probeKey)
      if (!receipt) continue
      await waitForReceipts([receipt])
      idle.push(receipt)
    }

    const bursts = []
    const burstReceipts = []
    const slowTests = []
    for (let round = 0; round < rounds; round++) {
      const start = performance.now()
      const receipts = await submitBurst(burstKeys, eventsPerAccount, start)
      if (!receipts.length) throw new Error('The entire burst was rate limited')
      await waitForReceipts(receipts)
      const drainMs = Math.max(...receipts.map(({ respondedAt }) => respondedAt)) - start
      bursts.push({
        deliveries: receipts.length,
        drainMs: +drainMs.toFixed(1),
        deliveriesPerSecond: +(receipts.length * 1000 / drainMs).toFixed(1),
      })
      burstReceipts.push(...receipts)

      const slow = await submit(probeKey, true)
      if (!slow) throw new Error('Slow probe was rate limited')
      await until(() => slow.arrivedAt, 'slow webhook to start')
      const fast = await submit(probeKey)
      if (!fast) throw new Error('Fast probe was rate limited')
      await waitForReceipts([slow, fast])
      slowTests.push({ fastPickupMs: +pickupMs(fast).toFixed(1), fastFinishedFirst: fast.respondedAt < slow.respondedAt })
      process.stderr.write(`${provider}: burst and slow-endpoint round ${round + 1}/${rounds} complete\n`)
    }

    return {
      provider,
      accepted,
      limited,
      limitReasons,
      duplicateReceipts: duplicateReceipts([...attempts.values()]),
      idlePickupMs: stats(idle.map(pickupMs)),
      burstPickupMs: stats(burstReceipts.map(pickupMs)),
      bursts,
      slowTests,
    }
  } catch (error) {
    throw new Error(`${provider}: ${error.message}\n${(errorLogs + logs).split('\n').filter((line) => /fail:|warn:|Exception/.test(line)).slice(-12).join('\n')}`)
  } finally {
    if (app) await stopApp(app)
    receiver.closeAllConnections()
    await new Promise((resolve) => receiver.close(resolve))
  }
}

const resources = []
const scratch = await mkdtemp(join(tmpdir(), 'relay-queue-benchmark-'))
let queueUrl
try {
  console.error(rabbitLoad ? 'Setting up local RabbitMQ and PostgreSQL' : `Setting up isolated queues and PostgreSQL (${region})`)
  command('dotnet', ['build', 'Relay.slnx', '-c', 'Release'])
  let awsEnv = {}
  if (!rabbitLoad) {
    const credentials = JSON.parse(aws('configure', 'export-credentials', '--format', 'process'))
    queueUrl = aws('sqs', 'create-queue', '--queue-name', queueName,
      '--attributes', 'ReceiveMessageWaitTimeSeconds=20,MessageRetentionPeriod=3600',
      '--query', 'QueueUrl', '--output', 'text')
    if (!queueUrl.startsWith('https://') || !queueUrl.endsWith('/' + queueName)) {
      queueUrl = undefined
      throw new Error('AWS did not return the expected benchmark queue URL')
    }
    awsEnv = {
      AWS_ACCESS_KEY_ID: credentials.AccessKeyId,
      AWS_SECRET_ACCESS_KEY: credentials.SecretAccessKey,
      ...(credentials.SessionToken ? { AWS_SESSION_TOKEN: credentials.SessionToken } : {}),
      AWS_REGION: region,
      RELAY_SQS_QUEUE_URL: queueUrl,
    }
  }
  const postgres = docker('run', '--rm', '-d', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD=benchmark', 'postgres:16-alpine')
  resources.push(postgres)
  const rabbit = docker('run', '--rm', '-d', '-p', '127.0.0.1::5672', '-p', '127.0.0.1::15672', 'rabbitmq:4.4.1-management')
  resources.push(rabbit)
  const port = (container, number) => docker('port', container, `${number}/tcp`).split(':').at(-1)
  const dbPort = port(postgres, 5432)
  const rabbitPort = port(rabbit, 5672)
  const managementPort = port(rabbit, 15672)
  await until(async () => {
    try {
      return (await fetch(`http://127.0.0.1:${managementPort}/api/overview`, {
        headers: { Authorization: 'Basic Z3Vlc3Q6Z3Vlc3Q=' },
        signal: AbortSignal.timeout(500),
      })).ok
    } catch { return false }
  }, 'RabbitMQ')
  await until(() => {
    try {
      docker('exec', postgres, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres')
      return true
    } catch { return false }
  }, 'PostgreSQL')

  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('AWS_')))
  const results = []
  const providers = rabbitLoad ? ['rabbitmq'] : sqsLoad ? ['sqs'] : ['sqs', 'rabbitmq']
  for (const provider of providers) {
    const database = `relay_${provider}`
    docker('exec', postgres, 'createdb', '-U', 'postgres', database)
    results.push(await runProvider(provider, {
      ...inherited,
      ...awsEnv,
      ASPNETCORE_ENVIRONMENT: 'Development',
      DOTNET_ENVIRONMENT: 'Development',
      ASPNETCORE_URLS: 'http://127.0.0.1:0',
      ENVIRONMENT_TYPE: 'prod',
      DATABASE_URL: `postgresql://postgres:benchmark@127.0.0.1:${dbPort}/${database}?sslmode=disable`,
      Database__ApplyMigrations: 'true',
      Database__SeedDemoData: 'false',
      DataProtection__KeyDirectory: join(scratch, provider),
      Webhooks__AllowLocalDestinations: 'true',
      RENDER: 'false',
      RELAY_QUEUE_PROVIDER: provider,
      RELAY_QUEUE_BROKER_URI: `amqp://guest:guest@127.0.0.1:${rabbitPort}/%2f`,
      RELAY_QUEUE_NAME: queueName,
    }))
  }

  console.log(JSON.stringify({
    ...(rabbitLoad ? {} : { region }),
    topology: rabbitLoad ? 'Local Relay, receiver, PostgreSQL and RabbitMQ.' :
      'Local Relay, receiver, PostgreSQL and RabbitMQ. Real AWS SQS over the network.',
    configuration: loadBenchmark ?
      { loadAccounts, loadEventsPerAccount, loadBurstSize, loadBurstIntervalMs, burstIntervalMs, duplicateObservationMs } :
      { burstAccounts, eventsPerAccount, burstIntervalMs, idleSamples, idleGapMs, rounds, slowDelayMs },
    results,
  }, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  for (const container of resources.reverse()) {
    try { docker('stop', '-t', '3', container) } catch { process.exitCode = 1 }
  }
  if (queueUrl) {
    try {
      aws('sqs', 'delete-queue', '--queue-url', queueUrl)
      console.error(`Deleted temporary SQS queue ${queueName}`)
    } catch {
      console.error(`Could not delete temporary SQS queue ${queueName} in ${region}`)
      process.exitCode = 1
    }
  }
  await rm(scratch, { recursive: true, force: true })
}
