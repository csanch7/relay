import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { setTimeout } from 'node:timers/promises'
import type {
  IncomingHttpHeaders,
  IncomingMessage,
  ServerResponse,
} from 'node:http'

interface QueueMessage {
  MessageId: string
  MD5OfBody: string
  Body: string
}

interface SqsRequest {
  QueueUrl: string
  MessageBody: string
  ReceiptHandle: string
  VisibilityTimeout: number
  WaitTimeSeconds?: number
}

export class SqsStub {
  readonly published: QueueMessage[] = []
  readonly deleted: QueueMessage[] = []
  readonly retryDelays: number[] = []
  readonly receiveFailures: ({ status: number; code: string } | null)[] = []
  readonly receiveWaitTimes: (number | undefined)[] = []
  readonly webhookStatuses: number[] = []
  readonly webhookRequests: {
    body: unknown
    rawBody: Buffer
    headers: IncomingHttpHeaders
  }[] = []
  private readonly visible: QueueMessage[] = []
  private readonly inFlight = new Map<string, QueueMessage>()
  private readonly server = createServer((request, response) => {
    void this.handle(request, response).catch((error: unknown) => {
      response.writeHead(500).end(String(error))
    })
  })

  origin = ''
  webhookRedirect: string | undefined
  beforeWebhookResponse?: (url: string) => Promise<void>

  async start() {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(0, '127.0.0.1', resolve)
    })
    const address = this.server.address()
    if (!address || typeof address === 'string')
      throw new Error('SQS stub did not bind a TCP port.')
    this.origin = `http://127.0.0.1:${address.port}`
  }

  get queueUrl() {
    return `${this.origin}/123456789012/relay`
  }

  get webhookUrl() {
    return `${this.origin}/webhook`
  }

  async stop() {
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve())
      this.server.closeAllConnections()
    })
  }

  redeliver(message: QueueMessage) {
    this.visible.push(message)
  }

  expireVisibility() {
    this.visible.push(...this.inFlight.values())
    this.inFlight.clear()
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const rawBody = Buffer.concat(chunks)
    const body: unknown = JSON.parse(rawBody.toString())
    if (request.url?.split('?')[0] === '/webhook') {
      this.webhookRequests.push({ body, rawBody, headers: request.headers })
      const status = this.webhookStatuses.shift() ?? 500
      await this.beforeWebhookResponse?.(request.url)
      if (status >= 300 && status < 400 && this.webhookRedirect) {
        response.setHeader('Location', this.webhookRedirect)
      }
      response.writeHead(status).end()
      return
    }

    const target = request.headers['x-amz-target']
    const action =
      typeof target === 'string' ? target.split('.').at(-1) : undefined
    if (action === 'ReceiveMessage') {
      const { WaitTimeSeconds } = body as SqsRequest
      this.receiveWaitTimes.push(WaitTimeSeconds)
      const failure = this.receiveFailures.shift()
      if (failure) {
        response.writeHead(failure.status, {
          'Content-Type': 'application/x-amz-json-1.0',
          'x-amzn-errortype': failure.code,
        })
        response.end(
          JSON.stringify({
            __type: failure.code,
            message: `Simulated ${failure.code}`,
          }),
        )
        return
      }
      if (this.visible.length === 0 && WaitTimeSeconds !== 0) {
        // Compress the queue's long-poll window so empty receives remain cheap in tests.
        await setTimeout(100)
      }
    }
    const result = this.handleSqs(action, body as SqsRequest)
    response.writeHead(200, { 'Content-Type': 'application/x-amz-json-1.0' })
    response.end(JSON.stringify(result))
  }

  private handleSqs(action: string | undefined, request: SqsRequest) {
    if (request.QueueUrl !== this.queueUrl)
      throw new Error('Unexpected SQS queue URL.')

    switch (action) {
      case 'SendMessage': {
        const message = {
          MessageId: randomUUID(),
          MD5OfBody: createHash('md5')
            .update(request.MessageBody)
            .digest('hex'),
          Body: request.MessageBody,
        }
        this.published.push(message)
        this.visible.push(message)
        return {
          MessageId: message.MessageId,
          MD5OfMessageBody: message.MD5OfBody,
        }
      }
      case 'ReceiveMessage': {
        const message = this.visible.shift()
        if (!message) return {}
        const receipt = randomUUID()
        this.inFlight.set(receipt, message)
        return { Messages: [{ ...message, ReceiptHandle: receipt }] }
      }
      case 'DeleteMessage':
        this.deleted.push(this.takeReceipt(request.ReceiptHandle))
        return {}
      case 'ChangeMessageVisibility':
        this.retryDelays.push(request.VisibilityTimeout)
        // Record the requested backoff and make the message available for the next test poll.
        this.visible.push(this.takeReceipt(request.ReceiptHandle))
        return {}
      default:
        throw new Error(`Unexpected SQS action ${action}.`)
    }
  }

  private takeReceipt(receipt: string) {
    const message = this.inFlight.get(receipt)
    if (!message) throw new Error('Unknown receipt handle.')
    this.inFlight.delete(receipt)
    return message
  }
}
