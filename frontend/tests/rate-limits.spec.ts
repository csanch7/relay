import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import { newAccountEmail, password, sendEvent, test } from './relay.fixture'

async function register(request: APIRequestContext, email = newAccountEmail()) {
  const response = await request.post('/api/register', {
    data: { email, password },
  })
  expect(response.status()).toBe(200)
  return ((await response.json()) as { apiKey: string }).apiKey
}

async function login(
  request: APIRequestContext,
  email: string,
  attempt = password,
) {
  return request.post('/api/login', { data: { email, password: attempt } })
}

function expectLimited(response: APIResponse) {
  expect(response.status()).toBe(429)
  expect(Number(response.headers()['retry-after'])).toBeGreaterThan(0)
}

test.describe('behind Render', () => {
  test.use({ onRender: true })

  test('uses the client address appended by Render for the IP limit', async ({
    request,
  }) => {
    const registerWithChain = (forwardedFor: string) =>
      request.post('/api/register', {
        data: { email: newAccountEmail(), password },
        headers: { 'X-Forwarded-For': forwardedFor },
      })

    for (let index = 0; index < 5; index++) {
      expect(
        (
          await registerWithChain(`192.0.2.${index + 1}, 198.51.100.1`)
        ).status(),
      ).toBe(200)
    }
    expectLimited(await registerWithChain('192.0.2.6, 198.51.100.1'))
    expect((await registerWithChain('192.0.2.6, 198.51.100.2')).status()).toBe(
      200,
    )
  })
})

test('limits registrations by IP even when local callers supply forwarded addresses', async ({
  request,
}) => {
  for (let index = 0; index < 6; index++) {
    const response = await request.post('/api/register', {
      data: { email: newAccountEmail(), password },
      headers: { 'X-Forwarded-For': `192.0.2.${index + 1}` },
    })
    if (index < 5) expect(response.status()).toBe(200)
    else expectLimited(response)
  }
})

test('starts a cooldown after five account failures and leaves other accounts available', async ({
  request,
}) => {
  const email = newAccountEmail()
  const otherEmail = newAccountEmail()
  await register(request, email)
  await register(request, otherEmail)

  for (let index = 0; index < 5; index++) {
    const response = await login(request, email, 'wrong-password')
    expect(response.status()).toBe(401)
  }
  expectLimited(await login(request, email.toUpperCase()))
  expect((await login(request, otherEmail)).status()).toBe(200)
})

test('limits login attempts by IP across different accounts', async ({
  request,
}) => {
  for (let index = 0; index < 30; index++) {
    expect((await login(request, newAccountEmail())).status()).toBe(401)
  }
  expectLimited(await login(request, newAccountEmail()))
})

test('limits replay and key rotation separately for each authenticated account', async ({
  request,
}) => {
  const email = newAccountEmail()
  await register(request, email)
  expect((await login(request, email)).status()).toBe(200)
  for (let index = 0; index < 10; index++) {
    expect(
      (await request.post(`/api/deliveries/${randomUUID()}/replay`)).status(),
    ).toBe(404)
  }
  expectLimited(await request.post(`/api/deliveries/${randomUUID()}/replay`))
  for (let index = 0; index < 3; index++) {
    expect((await request.post('/api/user/api-key')).status()).toBe(200)
  }
  expectLimited(await request.post('/api/user/api-key'))

  const otherEmail = newAccountEmail()
  await register(request, otherEmail)
  expect((await login(request, otherEmail)).status()).toBe(200)
  expect(
    (await request.post(`/api/deliveries/${randomUUID()}/replay`)).status(),
  ).toBe(404)
  expect((await request.post('/api/user/api-key')).status()).toBe(200)
})

test('event quota follows the verified account through API key rotation and replenishes', async ({
  request,
}) => {
  const email = newAccountEmail()
  const apiKey = await register(request, email)
  const send = (key: string) =>
    sendEvent(request, key, 'test.event', randomUUID())
  expect((await login(request, email)).status()).toBe(200)
  const batch = await Promise.all(
    Array.from({ length: 15 }, () => send(apiKey)),
  )
  expect(batch.map((response) => response.status())).toEqual(
    Array(15).fill(422),
  )

  const rotation = await request.post('/api/user/api-key')
  expect(rotation.status()).toBe(200)
  const replacement = ((await rotation.json()) as { apiKey: string }).apiKey
  expect((await send(apiKey)).status()).toBe(401)
  const afterRotation = await Promise.all(
    Array.from({ length: 15 }, () => send(replacement)),
  )
  expect(
    afterRotation.every((response) => [422, 429].includes(response.status())),
  ).toBe(true)
  const limited = afterRotation.find((response) => response.status() === 429)
  expect(limited).toBeDefined()
  expectLimited(limited!)

  const otherKey = await register(request)
  expect((await send(otherKey)).status()).toBe(422)
  await expect.poll(async () => (await send(replacement)).status()).toBe(422)
})
