import { randomUUID } from 'node:crypto'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  newAccountEmail,
  password,
  seedDestinationCopies,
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

test('makes support and retention information available before signup', async ({
  page,
}) => {
  await page.goto('/register')
  const footer = page.getByRole('navigation', { name: 'Support and policies' })
  await footer.getByRole('link', { name: 'Privacy and retention' }).click()
  await expect(
    page.getByRole('heading', { name: 'Privacy and retention' }),
  ).toBeVisible()
  await expect(
    page.getByText(/created more than seven days before the run/),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Relay Support', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Support', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('link', { name: 'chris.sanchez0505@gmail.com' }),
  ).toHaveAttribute('href', 'mailto:chris.sanchez0505@gmail.com')
})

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

test('opens standalone developer docs in a new tab from workspace links', async ({
  page,
  request,
}) => {
  await page.goto('/docs')
  await expect(
    page.getByRole('heading', { name: 'Developer docs' }),
  ).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'Workspace', exact: true }),
  ).toHaveCount(0)

  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.ok()).toBe(true)
  await page.goto('/overview')
  await signIn(page, email)
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()

  const docsLink = page.getByRole('link', { name: /Developer docs/ })
  const [docs] = await Promise.all([
    page.waitForEvent('popup'),
    docsLink.click(),
  ])
  await expect(docs).toHaveURL(/\/docs$/)
  await expect(
    docs.getByRole('heading', { name: 'Developer docs' }),
  ).toBeVisible()
  await expect(
    docs.getByRole('navigation', { name: 'Workspace', exact: true }),
  ).toHaveCount(0)
  await expect(
    docs.getByRole('navigation', { name: 'On this page' }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/overview$/)
  await docs.close()

  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  const [settingsDocs] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: /Open docs/ }).click(),
  ])
  await expect(settingsDocs).toHaveURL(/\/docs$/)
  await expect(
    settingsDocs.getByRole('heading', { name: 'Developer docs' }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/settings$/)
  await settingsDocs.close()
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
  const quota = page.getByRole('region', { name: 'Delivery quota' })
  await expect(quota).toContainText('200 of 200 remaining')
  await expect(quota).toContainText('5,000 of 5,000 remaining')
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
    page.getByText(relay.sqs.webhookUrl, { exact: true }),
  ).toBeVisible()

  relay.sqs.webhookStatuses.push(400, 204)
  const eventKey = await submitEvent(request, apiKey, eventType)
  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(1)
  await page.getByRole('link', { name: 'Deliveries', exact: true }).click()
  const delivery = page.getByRole('row').filter({ hasText: eventType })
  await expect(delivery.getByText('Failed', { exact: true })).toBeVisible()
  await delivery.getByRole('link').click()
  await expect(
    page.getByRole('heading', { name: 'Delivery attempts' }),
  ).toBeVisible()
  const information = page.getByLabel('Delivery information')
  await expect(information).toContainText(relay.sqs.webhookUrl)
  await expect(information).toContainText(eventKey)
  await expect(information).toContainText(
    relay.delivery(eventKey).id.toLowerCase(),
  )
  await expect(
    information.getByRole('button', { name: 'Copy delivery ID' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Replay', exact: true }).click()

  await expect.poll(() => relay.sqs.deleted.length, { timeout: 12_000 }).toBe(2)
  await expect(page.getByText('Delivered', { exact: true })).toBeVisible({
    timeout: 12_000,
  })
  await expect(
    page.getByText(`Delivery completed for ${eventType}.`),
  ).toBeVisible()
  await expect(
    page.getByText('Previous failure:', { exact: false }),
  ).toHaveCount(0)
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(quota).toContainText('198 of 200 remaining')
  await expect(quota).toContainText('4,998 of 5,000 remaining')
  relay.db
    .prepare(
      'UPDATE Users SET DailyWebhookDeliveries = 144, MonthlyWebhookDeliveries = 2150',
    )
    .run()
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(quota).toContainText('56 of 200 remaining')
  await expect(quota).toContainText('2,850 of 5,000 remaining')
})

test('searches and filters delivery history and resets pagination', async ({
  page,
  request,
  relay,
}) => {
  const email = newAccountEmail()
  const registration = await request.post('/api/register', {
    data: { email, password },
  })
  expect(registration.ok()).toBe(true)
  const { apiKey } = await registration.json()
  await page.goto('/deliveries')
  await signIn(page, email)
  await expect(
    page.getByRole('heading', { name: 'Deliveries', exact: true }),
  ).toBeVisible()

  for (let i = 0; i < 4; i++) {
    expect(
      (
        await page.request.post('/api/destinations', {
          data: { url: relay.sqs.webhookUrl, eventType: 'order.created' },
        })
      ).ok(),
    ).toBe(true)
  }
  expect(
    (
      await page.request.post('/api/destinations', {
        data: {
          url: `${relay.sqs.webhookUrl}?target=receipt`,
          eventType: 'invoice.paid',
        },
      })
    ).ok(),
  ).toBe(true)
  relay.sqs.webhookStatuses.push(...Array<number>(16).fill(400))
  for (let i = 0; i < 4; i++) {
    await submitEvent(request, apiKey, 'order.created')
  }
  await expect
    .poll(() => relay.sqs.deleted.length, { timeout: 20_000 })
    .toBe(16)
  relay.sqs.webhookStatuses.push(204)
  expect(
    (
      await sendEvent(request, apiKey, 'invoice.paid', 'invoice-unique-key')
    ).status(),
  ).toBe(202)
  await expect
    .poll(() => relay.sqs.deleted.length, { timeout: 12_000 })
    .toBe(17)
  await page.reload()

  const search = page.getByRole('searchbox', { name: 'Search deliveries' })
  const rows = page
    .getByRole('table', { name: 'Delivery history' })
    .locator('tbody tr')
  const pagination = page.getByRole('navigation', {
    name: 'Delivery history pagination',
  })
  await expect(rows).toHaveCount(15)
  await pagination.getByRole('button', { name: 'Next' }).click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await expect(rows).toHaveCount(2)

  await search.fill('  UNIQUE-KEY  ')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('invoice-unique-key')
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(search).toBeFocused()

  await search.fill('ORDER.CREATED')
  await expect(rows).toHaveCount(15)
  await expect(rows.first()).toContainText('order.created')

  await search.fill('RECEIPT')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('invoice.paid')

  await search.fill('does-not-exist')
  await expect(page.getByText('No matching deliveries')).toBeVisible()

  await search.clear()
  await expect(rows).toHaveCount(15)
  await expect(pagination.getByText('Page 1')).toBeVisible()

  const status = page.getByLabel('Status', { exact: true })
  await pagination.getByRole('button', { name: 'Next' }).click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await status.selectOption({ label: 'Delivered' })
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('invoice.paid')
  await expect(pagination.getByText('Page 1')).toBeVisible()

  await status.selectOption({ label: 'Failed' })
  await expect(rows).toHaveCount(15)
  await expect(rows.first()).toContainText('order.created')
  await search.fill('receipt')
  await expect(page.getByText('No matching deliveries')).toBeVisible()

  await search.clear()
  await expect(rows).toHaveCount(15)
  await status.selectOption({ label: 'In Progress' })
  await expect(page.getByText('No matching deliveries')).toBeVisible()
  await status.selectOption({ label: 'All statuses' })
  await expect(rows).toHaveCount(15)
  await expect(rows.first()).toContainText('invoice.paid')

  await page.getByRole('link', { name: 'Overview' }).click()
  const failed = page.getByRole('region', { name: 'Failed deliveries' })
  await expect(failed.getByRole('listitem')).toHaveCount(5)
  await expect(
    failed.getByRole('button', { name: 'Replay order.created' }),
  ).toHaveCount(5)
  const firstDelivery = await failed
    .getByRole('link')
    .first()
    .getAttribute('href')
  await failed.getByRole('button', { name: 'Next' }).click()
  await expect(failed.getByRole('status')).toHaveText('Page 2')
  await expect(failed.getByRole('listitem')).toHaveCount(5)
  await expect(failed.getByRole('link').first()).not.toHaveAttribute(
    'href',
    firstDelivery!,
  )
  await expect(page.getByText('No deliveries in progress.')).toBeVisible()

  const replayedDelivery = await failed
    .getByRole('link')
    .first()
    .getAttribute('href')
  relay.sqs.webhookStatuses.push(204)
  await failed
    .getByRole('button', { name: 'Replay order.created' })
    .first()
    .click()
  await expect(
    failed.getByText('Delivery completed for order.created.'),
  ).toBeVisible({ timeout: 12_000 })
  await expect(failed.getByRole('link').first()).not.toHaveAttribute(
    'href',
    replayedDelivery!,
  )
  await expect(failed.getByRole('navigation').getByText('Page 2')).toBeVisible()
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
  const archiveDialog = page.getByRole('dialog', {
    name: 'Archive destination?',
  })
  await expect(archiveDialog).toBeVisible()
  await expect(archiveDialog).toContainText(url)
  await expect(
    archiveDialog.getByRole('button', { name: 'Cancel' }),
  ).toBeFocused()
  await archiveDialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(activity).toBeVisible()
  await page
    .getByRole('button', { name: `Archive ${url} for ${eventType}` })
    .click()
  await archiveDialog
    .getByRole('button', { name: 'Archive destination' })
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
  await expect(page.getByText(url, { exact: true })).toHaveCount(0)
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

  const created = await page.request.post('/api/destinations', {
    data: { url: relay.sqs.webhookUrl, eventType: 'order.created.0' },
  })
  expect(created.ok()).toBe(true)
  const { id } = await created.json()
  seedDestinationCopies(
    relay,
    id,
    Array.from({ length: 15 }, (_, i) => ({
      url: relay.sqs.webhookUrl,
      eventType: `order.created.${i + 1}`,
    })),
  )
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
  await expect(list.getByRole('link')).toHaveCount(0)
  const eventTypes = list.locator('.destination-list-info code')
  const firstPage = await eventTypes.allTextContents()
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  expect(firstPage).not.toContain(await eventTypes.textContent())
  await expect(next).toBeDisabled()

  await previous.click()
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(15)
  expect(await eventTypes.allTextContents()).toEqual(firstPage)
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await list.getByRole('button', { name: /Archive/ }).click()
  await page
    .getByRole('dialog', { name: 'Archive destination?' })
    .getByRole('button', { name: 'Archive destination' })
    .click()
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

  const created = await page.request.post('/api/destinations', {
    data: {
      url: `${relay.sqs.webhookUrl}?target=receipt`,
      eventType: 'order.created.0',
    },
  })
  expect(created.ok()).toBe(true)
  const { id } = await created.json()
  seedDestinationCopies(
    relay,
    id,
    Array.from({ length: 16 }, (_, i) => ({
      url: relay.sqs.webhookUrl,
      eventType: `order.created.${i + 1}`,
    })),
  )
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
  await expect(list.getByRole('link')).toHaveCount(0)
  const eventTypes = list.locator('.destination-list-info code')
  const firstPage = await eventTypes.allTextContents()
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  await expect(list.getByRole('listitem')).toHaveCount(2)
  await expect(next).toBeDisabled()
  for (const eventType of await eventTypes.allTextContents()) {
    expect(firstPage).not.toContain(eventType)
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
  expect(await eventTypes.allTextContents()).toEqual(firstPage)

  await next.click()
  await expect(pagination.getByText('Page 2')).toBeVisible()
  const search = page.getByRole('searchbox', {
    name: 'Search signed destinations',
  })
  await search.fill('  RECEIPT  ')
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(eventTypes).toHaveText('order.created.0')
  await expect(pagination.getByText('Page 1')).toBeVisible()
  await expect(search).toBeFocused()

  await search.fill('ORDER.CREATED.2')
  await expect(eventTypes).toHaveText('order.created.2')
  await list
    .getByRole('button', { name: 'Show encrypted signing secret' })
    .click()
  await expect(
    list.getByRole('button', { name: 'Hide encrypted signing secret' }),
  ).toBeVisible()

  await search.fill('no-match')
  await expect(page.getByText('No matching signed destinations')).toBeVisible()
  await search.clear()
  await expect(list.getByRole('listitem')).toHaveCount(15)
  await expect(pagination.getByText('Page 1')).toBeVisible()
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
  const rotationDialog = page.getByRole('dialog', { name: 'Rotate API key?' })
  await expect(
    rotationDialog.getByRole('button', { name: 'Cancel' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(rotationDialog).toBeHidden()
  expect(
    (
      await sendEvent(request, original, 'order.created', randomUUID())
    ).status(),
  ).toBe(422)
  await page.getByRole('button', { name: 'Rotate API key' }).click()
  await rotationDialog.getByRole('button', { name: 'Rotate API key' }).click()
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
