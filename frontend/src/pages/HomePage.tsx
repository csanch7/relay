import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import AuthButton from '../components/AuthButton'
import RelayWordmark from '../components/RelayWordmark'
import './HomePage.css'

function HomePage() {
  const { authenticated, isCheckingSession } = useAuth()

  return (
    <div className="home-page">
      <header className="home-brand">
        <RelayWordmark />
        <div className="home-header-actions">
          <Link className="button button-secondary" to="/docs">
            Docs
          </Link>
          <AuthButton />
        </div>
      </header>

      <main className="home-hero">
        <div className="home-copy">
          <h1>Deliver and replay webhooks.</h1>
          <p>
            Route events to your destinations, track each delivery attempt, and
            replay failures when you’re ready.
          </p>
          <div className="home-actions" aria-busy={isCheckingSession}>
            {!isCheckingSession &&
              (authenticated ? (
                <Link className="button button-primary" to="/overview">
                  Open workspace <span aria-hidden="true">→</span>
                </Link>
              ) : (
                <Link className="button button-primary" to="/register">
                  Create an account <span aria-hidden="true">→</span>
                </Link>
              ))}
          </div>
        </div>

        <div
          className="home-art"
          role="img"
          aria-label="Example delivery: Relay routes an order.created event to a destination. The initial delivery fails with HTTP 400, then a replay succeeds with HTTP 200."
        >
          <div className="home-diagram" aria-hidden="true">
            <div className="home-flow">
              <div className="home-flow-node">
                <span className="home-flow-icon">{'{ }'}</span>
                <span className="home-flow-label">Event</span>
              </div>
              <div className="home-flow-node">
                <span className="home-flow-icon home-flow-icon-brand">
                  <img src="/relay-favicon.png" alt="" width={68} height={68} />
                </span>
                <span className="home-flow-label">Relay</span>
              </div>
              <div className="home-flow-node">
                <span className="home-flow-icon home-flow-icon-destination">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <rect x="3" y="4" width="18" height="7" rx="2" />
                    <rect x="3" y="13" width="18" height="7" rx="2" />
                    <path d="M7 7.5h2m-2 9h2" strokeLinecap="round" />
                  </svg>
                </span>
                <span className="home-flow-label">Destination</span>
              </div>
            </div>

            <div className="home-attempts">
              <div className="home-attempts-heading">
                <span>Example delivery</span>
                <code>order.created</code>
              </div>
              <div className="home-attempt home-attempt-failed">
                <span className="home-attempt-marker">
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  >
                    <path d="m5 5 6 6m0-6-6 6" />
                  </svg>
                </span>
                <div className="home-attempt-description">
                  <span>Initial delivery</span>
                  <code>400 Bad Request</code>
                </div>
                <span className="home-attempt-status">Failed</span>
              </div>
              <div className="home-attempt home-attempt-delivered">
                <span className="home-attempt-marker">
                  <svg
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m4 8 3 3 5-6" />
                  </svg>
                </span>
                <div className="home-attempt-description">
                  <span>Replay</span>
                  <code>200 OK</code>
                </div>
                <span className="home-attempt-status">Delivered</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default HomePage
