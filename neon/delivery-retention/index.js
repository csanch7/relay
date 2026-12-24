import pg from 'pg'

const triggerName = 'delivery-retention-nightly'
const retentionMs = 7 * 24 * 60 * 60 * 1000
const batchSize = 1000
const maxBatches = 100
const databaseUrl = process.env.DATABASE_URL
const pool = databaseUrl ? new pg.Pool({
  connectionString: databaseUrl,
  max: 1,
  connectionTimeoutMillis: 10_000,
  statement_timeout: 5_000,
  allowExitOnIdle: true,
}) : null

pool?.on('error', (error) => {
  console.error('Idle retention database connection closed', { code: error.code })
})

// The status values follow Relay's DeliveryStatus enum: Failed = 0, Delivered = 1.
// Keep an event's idempotency key while any delivery in its fanout still needs it.
const deleteBatch = `
  WITH expired AS (
    SELECT delivery."Id"
    FROM "Deliveries" AS delivery
    WHERE delivery."CreatedAt" < $1
      AND delivery."Status" IN (0, 1)
      AND NOT delivery."AttemptInFlight"
      AND NOT EXISTS (
        SELECT 1
        FROM "Deliveries" AS sibling
        WHERE sibling."UserId" = delivery."UserId"
          AND sibling."IdempotencyKey" = delivery."IdempotencyKey"
          AND (sibling."CreatedAt" >= $1
            OR sibling."Status" NOT IN (0, 1)
            OR sibling."AttemptInFlight")
      )
    ORDER BY delivery."CreatedAt", delivery."Id"
    LIMIT $2
    FOR UPDATE OF delivery SKIP LOCKED
  )
  DELETE FROM "Deliveries" AS delivery
  USING expired
  WHERE delivery."Id" = expired."Id";
`

export default {
  async fetch(request) {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/') {
      return new Response(null, { status: 404 })
    }

    // Neon strips client-supplied X-Neon-* headers at its public ingress.
    const invocationId = request.headers.get('x-neon-trigger-invocation-id')
    const payload = invocationId && await request.json().catch(() => null)
    if (!invocationId || payload?.invocation_id !== invocationId ||
        payload.trigger?.type !== 'schedule' || payload.trigger?.name !== triggerName) {
      return new Response(null, { status: 401 })
    }

    const scheduledAt = payload.data?.scheduled_at
    const scheduledTime = typeof scheduledAt === 'string' ? Date.parse(scheduledAt) : NaN
    if (!Number.isFinite(scheduledTime)) {
      return new Response(null, { status: 400 })
    }
    if (!pool) {
      return new Response('Database connection is unavailable.', { status: 503 })
    }

    const cutoff = new Date(scheduledTime - retentionMs)
    let deleted = 0
    try {
      for (let batch = 0; batch < maxBatches; batch++) {
        const result = await pool.query(deleteBatch, [cutoff, batchSize])
        deleted += result.rowCount
        if (result.rowCount < batchSize) break
      }
    } catch (error) {
      console.error('Delivery retention batch failed', { scheduledAt, deleted, code: error.code })
      return new Response('Delivery retention batch failed.', { status: 500 })
    }

    console.log('Delivery retention completed', { scheduledAt, deleted })
    return Response.json({ deleted })
  },
}
