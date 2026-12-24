import { Link } from 'react-router-dom'

export default function PrivacyPage() {
  return (
    <main className="page shell information-page">
      <header className="page-heading">
        <h1>Privacy and retention</h1>
        <p>
          What Relay stores to deliver webhooks and how long it keeps delivery
          history.
        </p>
      </header>

      <section className="panel page-section information-section">
        <h2>Account and service data</h2>
        <p>
          Relay stores your email address, password and API key hashes, and
          usage counters to manage your account and enforce limits. The
          dashboard uses a session cookie to keep you signed in. Relay stores
          destination URLs, event subscriptions, and encrypted destination
          signing secrets.
        </p>
        <p>
          Relay stores submitted event payloads, idempotency keys, delivery
          attempts, and limited previews of endpoint responses so you can track
          and replay deliveries. Relay sends your event payloads to the
          destinations you configure. Include only the data your integration
          needs.
        </p>
        <p>
          Relay uses Render to host the app, Neon PostgreSQL to store data, and
          Amazon SQS to queue delivery messages.
        </p>
      </section>

      <section
        className="panel page-section information-section"
        id="retention"
      >
        <h2>Delivery retention</h2>
        <p>
          Relay runs cleanup daily at 03:00 UTC. It removes delivered or failed
          deliveries created more than seven days before the run, along with
          their payloads and attempt history. Relay keeps all deliveries sharing
          an idempotency key within your account while any of them is in
          progress or has an attempt in flight.
        </p>
        <p>
          After cleanup removes the last delivery for a key, submitting that key
          again can create new deliveries. The cleanup applies to delivery
          history. Account and destination records have a separate lifecycle,
          and infrastructure backups, logs, and queue messages follow their
          configured retention settings.
        </p>
      </section>

      <section className="panel page-section information-section">
        <h2>Privacy requests</h2>
        <p>
          Contact <Link to="/support">Relay Support</Link> for questions about
          your data or to request access, correction, or deletion.
        </p>
      </section>
    </main>
  )
}
