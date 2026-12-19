import { Link } from 'react-router-dom'
import CopyableValue from '../components/CopyableValue'
import {
  curlExample,
  nodeReceiverExample,
  nodeSenderExample,
} from './developerExamples'
import './DeveloperDocsPage.css'

function CodeExample({ title, code }: { title: string; code: string }) {
  return (
    <figure className="docs-example">
      <figcaption>{title}</figcaption>
      <CopyableValue value={code} label={title}>
        <pre tabIndex={0} aria-label={title}>
          <code>{code}</code>
        </pre>
      </CopyableValue>
    </figure>
  )
}

export default function DeveloperDocsPage() {
  return (
    <main className="page shell docs-page">
      <header className="page-heading docs-intro">
        <h1>Developer docs</h1>
        <p>
          Send events to Relay and verify deliveries at your webhook endpoint.
        </p>
      </header>

      <div className="docs-layout">
        <nav className="docs-contents" aria-label="On this page">
          <a href="#send-events">Send an event</a>
          <a href="#verify-webhooks">Verify webhooks</a>
          <a href="#check-deliveries">Check deliveries</a>
        </nav>

        <div className="docs-sections">
          <section className="panel page-section docs-section" id="send-events">
            <h2>Send an event</h2>
            <p>
              Add a <Link to="/destinations">destination</Link> for{' '}
              <code>order.created</code> and save the signing secret shown when
              you create it. Use the API key from registration to submit events.
              You can issue a new key in <Link to="/settings">Settings</Link>.
              Rotating it revokes the previous key.
            </p>
            <p>
              Send <code>type</code> and <code>data</code> to{' '}
              <code>POST /api/events</code>. Relay creates one delivery per
              active destination with that exact event type. If no destinations
              match a new event, Relay returns{' '}
              <code>422 Unprocessable Content</code>. Configure an active
              destination for that type and retry with the same key.
            </p>
            <p>
              Event types must contain at least two nonempty dot-separated
              segments, use lowercase letters, numbers, underscores or hyphens,
              and be at most 128 characters. For example,{' '}
              <code>user.password_reset</code> is valid. Invalid event types
              return <code>400 Bad Request</code>.
            </p>
            <p>
              The <code>data</code> field must be a JSON object. Both the
              submitted and serialized payload must fit within 64 KiB, and the
              entire request body must fit within 256 KiB. Larger requests
              return <code>413 Content Too Large</code>. Destination URLs can be
              up to 2,048 characters long.
            </p>
            <CodeExample
              title="cURL sender"
              code={curlExample(window.location.origin)}
            />
            <p>
              Provide one <code>Idempotency-Key</code> with 1–128 characters and
              no spaces or control characters. Keep the same key when retrying a
              submission. When the key already has deliveries, a matching
              submission reuses them. Changing the type or payload with that key
              returns <code>409 Conflict</code>. Use a fresh event ID and key to
              create another test delivery.
            </p>
            <p>
              For JavaScript, use the same environment variables and run the
              following as <code>node send-event.mjs</code>.
            </p>
            <CodeExample title="Node.js sender" code={nodeSenderExample} />
          </section>

          <section
            className="panel page-section docs-section"
            id="verify-webhooks"
          >
            <h2>Verify webhooks</h2>
            <p>
              Relay sends the submitted <code>data</code> value as the JSON
              request body. Verify the signature against the original body bytes
              before parsing JSON. Use the full <code>whsec_…</code> signing
              secret for this destination.
            </p>
            <ol>
              <li>
                Read <code>Relay-Timestamp</code> and{' '}
                <code>Relay-Signature</code>.
              </li>
              <li>
                Compute HMAC-SHA256 over the timestamp, a literal period, and
                the raw body, using the signing secret as the key.
              </li>
              <li>
                Compare the digest in constant time to the hex value after{' '}
                <code>sha256=</code>. Reject stale timestamps and invalid
                signatures with <code>401</code>.
              </li>
            </ol>
            <p>
              Install Express with <code>npm install express</code>. Save the
              example as <code>receiver.mjs</code>, set{' '}
              <code>RELAY_SIGNING_SECRET</code>, and run{' '}
              <code>node receiver.mjs</code>. Point your destination to its{' '}
              <code>/webhooks/relay</code> endpoint.
            </p>
            <CodeExample
              title="Node.js webhook receiver"
              code={nodeReceiverExample}
            />
            <p>
              The example allows five minutes of clock skew. Add your
              application’s processing or durable handoff before acknowledging a
              verified webhook with <code>2xx</code>. In an existing Express
              app, mount the webhook route before any global{' '}
              <code>express.json()</code> middleware.
            </p>
          </section>

          <section
            className="panel page-section docs-section"
            id="check-deliveries"
          >
            <h2>Check deliveries</h2>
            <p>
              Open <Link to="/deliveries">Deliveries</Link> to see the result
              for each destination, inspect attempts, or replay a failed
              delivery. Design the receiver to handle duplicate requests.
            </p>
            <dl className="docs-headers">
              <div>
                <dt>
                  <code>Relay-Delivery-Id</code>
                </dt>
                <dd>Identifies the delivery across attempts and replays.</dd>
              </div>
              <div>
                <dt>
                  <code>Relay-Delivery-Run</code>
                </dt>
                <dd>
                  Starts at 0. Manual replay increments it, and automatic
                  retries reuse it.
                </dd>
              </div>
            </dl>
            <p>
              These two headers are delivery metadata. The signature covers the
              timestamp and body. To deduplicate side effects, store a stable
              event ID from the verified payload, such as the{' '}
              <code>eventId</code> in the examples above.
            </p>
          </section>
        </div>
      </div>
    </main>
  )
}
