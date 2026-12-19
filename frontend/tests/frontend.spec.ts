import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  newAccountEmail,
  password,
  sendEvent,
  submitEvent,
  test,
} from './relay.fixture'

async function signIn(page: Page, email: string) {
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

async function openDestinationForm(page: Page, url: string, eventType: string) {
  await page.getByRole('button', { name: 'Add destination' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Endpoint URL').fill(url)
  await dialog.getByLabel('Event type').fill(eventType)
  return dialog
}

test('shows live password requirements and prevents invalid registrations', async ({
  page,
}) => {
  await page.goto('/register')
  await page.getByLabel('Email', { exact: true }).fill(newAccountEmail())
  const passwordInput = page.getByLabel('Password', { exact: true })
  const rules = page.locator('#password-requirements')
  await expect(rules).toBeHidden()

  await passwordInput.fill('Short1!')
  await expect(rules).toBeVisible()
  await expect(rules.locator('[data-valid="true"]')).toHaveCount(5)
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true')
  await page.getByLabel('Confirm password').fill('Short1!')
  await expect(rules).toBeHidden()
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Password does not meet the requirements.',
  )
  await expect(passwordInput).toBeFocused()
  await passwordInput.fill(password.padEnd(257, 'a'))
  await expect(rules.getByText('At most 256 characters')).toHaveAttribute(
    'data-valid',
    'false',
  )
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'true')
  await passwordInput.fill('RelayTest12!')
  await expect(rules.locator('[data-valid="true"]')).toHaveCount(6)
  await expect(passwordInput).toHaveAttribute('aria-invalid', 'false')

  await page.getByLabel('Confirm password').fill('RelayTest12!')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(
    page.getByRole('heading', { name: 'Your API key' }),
  ).toBeVisible()
})

test('shows registration email validation from the backend', async ({
  page,
}) => {
  await page.goto('/register')
  const emailInput = page.getByLabel('Email', { exact: true })
  await emailInput.fill('relay@example')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('alert')).toHaveText(
    'Enter a valid email address.',
  )
  await expect(emailInput).toBeFocused()
})

test('takes a signed-out user back to the requested page after sign-in', async ({
  page,
  request,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.ok()).toBe(true)

  await page.goto('/deliveries')
  await expect(page).toHaveURL(/\/login$/)
  await signIn(page, email)
  await expect(page).toHaveURL(/\/deliveries$/)
  await expect(
    page.getByRole('heading', { name: 'Deliveries', exact: true }),
  ).toBeVisible()
})

test('registers, creates a destination, views a failed delivery and replays it', async ({
  page,
  request,
  relay,
}) => {
  const email = newAccountEmail()
  const eventType = 'order.created'
  await page.goto('/register')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(
    page.getByRole('heading', { name: 'Your API key' }),
  ).toBeVisible()
  const apiKey = await page.getByLabel('API key', { exact: true }).inputValue()
  expect(apiKey).toMatch(/^relay_/)

  await page.getByRole('link', { name: 'Continue to sign in' }).click()
  await signIn(page, email)
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await page.getByRole('link', { name: 'Destinations', exact: true }).click()
  const dialog = await openDestinationForm(
    page,
    relay.sqs.webhookUrl,
    eventType,
  )
  await dialog.getByRole('button', { name: 'Add destination' }).click()
  await expect(
    dialog.getByRole('heading', { name: 'Destination added' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(
    page.getByRole('link', { name: relay.sqs.webhookUrl }),
  ).toBeVisible()

  relay.sqs.webhookStatuses.push(400, 204)
  await submitEvent(request, apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  await page.getByRole('link', { name: 'Deliveries', exact: true }).click()
  const delivery = page.getByRole('row').filter({ hasText: eventType })
  await expect(delivery.getByText('Failed', { exact: true })).toBeVisible()
  await delivery.getByRole('link').click()
  await expect(
    page.getByRole('heading', { name: 'Delivery attempts' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Replay', exact: true }).click()
  await expect(
    page.getByText(`Replay queued for ${eventType}.`, { exact: false }),
  ).toBeVisible()

  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(2)
  await page.getByRole('button', { name: 'Refresh status' }).click()
  await expect(page.getByText('Delivered', { exact: true })).toBeVisible()
})

test('shows endpoint validation and keeps destination changes after a reload', async ({
  page,
  request,
  relay,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.status()).toBe(200)
  await page.goto('/destinations')
  await signIn(page, email)

  const url = relay.sqs.webhookUrl
  const eventType = 'invoice.paid'
  const dialog = await openDestinationForm(page, `${url}#invalid`, eventType)
  await expect(dialog.locator('#event-type-help')).toContainText(
    'Lowercase letters, numbers, underscores and hyphens only, up to 128 characters.',
  )
  await dialog.getByRole('button', { name: 'Add destination' }).click()
  await expect(dialog.getByRole('alert')).toHaveText(
    'Remove credentials or the fragment from the endpoint URL.',
  )
  await dialog.getByLabel('Endpoint URL').fill(url.padEnd(2049, 'a'))
  await dialog.getByRole('button', { name: 'Add destination' }).click()
  await expect(dialog.getByRole('alert')).toHaveText(
    'The endpoint URL must be 2,048 characters or fewer.',
  )
  await dialog.getByLabel('Endpoint URL').fill(url)
  const eventTypeInput = dialog.getByLabel('Event type', { exact: true })
  await eventTypeInput.fill('Invoice..paid')
  await dialog.getByRole('button', { name: 'Add destination' }).click()
  await expect(dialog.getByRole('alert')).toHaveText(
    'Enter a valid event type.',
  )
  await expect(eventTypeInput).toBeFocused()
  await eventTypeInput.fill(eventType)
  await dialog.getByRole('button', { name: 'Add destination' }).click()
  await expect(
    dialog.getByRole('heading', { name: 'Destination added' }),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()

  const activity = page.getByRole('switch', {
    name: `Active status for ${url} (${eventType})`,
  })
  await expect(activity).toBeChecked()
  await activity.click()
  await expect(activity).not.toBeChecked()
  await page.reload()
  await expect(activity).toBeVisible()
  await expect(activity).not.toBeChecked()
  await activity.click()
  await expect(activity).toBeChecked()

  await page
    .getByRole('button', { name: `Archive ${url} for ${eventType}` })
    .click()
  await expect(
    page.getByText('Destination archived.', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Destinations', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('No destinations yet', { exact: false }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: url })).toHaveCount(0)
})

test('paginates destinations and returns to the previous page after archiving the final item', async ({
  page,
  request,
  relay,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.ok()).toBe(true)
  await page.goto('/destinations')
  await signIn(page, email)
  await expect(
    page.getByRole('heading', { name: 'Destinations', exact: true }),
  ).toBeVisible()

  for (let i = 0; i < 16; i++) {
    const created = await page.request.post('/api/destinations', {
      data: { url: relay.sqs.webhookUrl, eventType: `order.created.${i}` },
    })
    expect(created.ok()).toBe(true)
  }
  const firstBatch = await page.request.get('/api/destinations')
  expect(await firstBatch.json()).toHaveLength(16)
  await page.reload()

  const list = page.getByRole('list', { name: 'Saved destinations' })
  const pagination = page.getByRole('navigation', {
    name: 'Destinations pagination',
  })
  const next = pagination.getByRole('button', { name: 'Next' })
  const previous = pagination.getByRole('button', { name: 'Previous' })
  await expect(list.getByRole('listitem')).toHaveCount(15)
  const firstPage = await list
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  expect(firstPage).not.toContain(
    await list.getByRole('link').getAttribute('href'),
  )
  await expect(next).toBeDisabled()

  await previous.click()
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(15)
  expect(
    await list
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(firstPage)
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await list.getByRole('button', { name: /Archive/ }).click()
  await expect(list.getByRole('listitem')).toHaveCount(15)
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(previous).toBeDisabled()
  await expect(next).toBeDisabled()
})

test('paginates signed destinations and preserves access to signing secrets', async ({
  page,
  request,
  relay,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.ok()).toBe(true)
  await page.goto('/signed-destinations')
  await signIn(page, email)
  await expect(page.getByRole('heading', { name: 'Endpoints' })).toBeVisible()

  for (let i = 0; i < 17; i++) {
    const created = await page.request.post('/api/destinations', {
      data: { url: relay.sqs.webhookUrl, eventType: `order.created.${i}` },
    })
    expect(created.ok()).toBe(true)
  }
  const firstBatch = await page.request.get('/api/destinations')
  expect(await firstBatch.json()).toHaveLength(16)
  await page.reload()

  const list = page.getByRole('list', { name: 'Endpoints' })
  const pagination = page.getByRole('navigation', {
    name: 'Signed destinations pagination',
  })
  const next = pagination.getByRole('button', { name: 'Next' })
  const previous = pagination.getByRole('button', { name: 'Previous' })
  await expect(list.getByRole('listitem')).toHaveCount(15)
  const firstPage = await list
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(next).toBeDisabled()
  for (const link of await list
    .getByRole('link')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')))) {
    expect(firstPage).not.toContain(link)
  }

  const endpoint = list.getByRole('listitem').first()
  await endpoint
    .getByRole('button', { name: 'Show encrypted signing secret' })
    .click()
  await expect(
    endpoint.getByRole('button', { name: 'Hide encrypted signing secret' }),
  ).toBeVisible()
  await previous.click()
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(15)
  expect(
    await list
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(firstPage)
})

test('rotates an API key in settings and revokes the old key', async ({
  page,
  request,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.status()).toBe(200)
  const original = ((await registration.json()) as { apiKey: string }).apiKey
  expect(original).toMatch(/^relay_/)
  await page.goto('/settings')
  await signIn(page, email)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Rotate API key' }).click()
  await expect(
    page.getByText('API key rotated. Save the new key somewhere secure.'),
  ).toBeVisible()
  const replacement = await page
    .getByRole('group', { name: 'New API key' })
    .locator('code')
    .innerText()
  expect(replacement).toMatch(/^relay_/)
  expect(replacement).not.toBe(original)

  const eventKey = randomUUID()
  const revoked = await sendEvent(request, original, 'order.created', eventKey)
  expect(revoked.status()).toBe(401)
  const authorized = await sendEvent(
    request,
    replacement,
    'order.created',
    eventKey,
  )
  expect(authorized.status()).toBe(422)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/login$/)
})
