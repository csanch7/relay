export function curlExample(origin: string) {
  return `export RELAY_URL='${origin}'
export RELAY_API_KEY='relay_replace_me'

curl --include --request POST "$RELAY_URL/api/events" \\
  --header "Authorization: Bearer $RELAY_API_KEY" \\
  --header 'Content-Type: application/json' \\
  --header 'Idempotency-Key: order-123-created' \\
  --data '{
    "type": "order.created",
    "data": { "eventId": "order-123-created", "orderId": "123" }
  }'`
}

export const nodeSenderExample = `const { RELAY_URL, RELAY_API_KEY } = process.env
if (!RELAY_URL || !RELAY_API_KEY) {
  throw new Error('Set RELAY_URL and RELAY_API_KEY first')
}

const eventId = 'order-123-created'
const response = await fetch(new URL('/api/events', RELAY_URL), {
  method: 'POST',
  headers: {
    Authorization: 'Bearer ' + RELAY_API_KEY,
    'Content-Type': 'application/json',
    'Idempotency-Key': eventId,
  },
  body: JSON.stringify({
    type: 'order.created',
    data: { eventId, orderId: '123' },
  }),
})

if (response.status !== 202) {
  throw new Error('Relay returned HTTP ' + response.status)
}
console.log('Event accepted')`

export const nodeReceiverExample = String.raw`import { createHmac, timingSafeEqual } from 'node:crypto'
import express from 'express'

const secret = process.env.RELAY_SIGNING_SECRET
if (!secret) throw new Error('Set RELAY_SIGNING_SECRET first')

const app = express()
const rawJson = express.raw({
  type: 'application/json',
  limit: '1mb',
  inflate: false,
})

app.post('/webhooks/relay', rawJson, (request, response) => {
  const timestamp = request.get('Relay-Timestamp') ?? ''
  const signature = request.get('Relay-Signature') ?? ''
  const match = /^sha256=([0-9a-f]{64})$/.exec(signature)
  const now = Math.floor(Date.now() / 1000)

  if (
    !Buffer.isBuffer(request.body) ||
    !/^\d{1,12}$/.test(timestamp) ||
    Math.abs(now - Number(timestamp)) > 300 ||
    !match
  ) {
    return response.sendStatus(401)
  }

  const expected = createHmac('sha256', secret)
    .update(timestamp + '.', 'utf8')
    .update(request.body)
    .digest()
  const received = Buffer.from(match[1], 'hex')

  if (!timingSafeEqual(expected, received)) {
    return response.sendStatus(401)
  }

  try {
    request.body = JSON.parse(request.body.toString('utf8'))
  } catch {
    return response.sendStatus(400)
  }

  // Hand off the verified payload in request.body here.
  return response.sendStatus(204)
})

app.listen(Number(process.env.PORT ?? 3000))`
