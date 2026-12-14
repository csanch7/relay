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

        <div className="home-art">
          <div className="home-flow" aria-hidden="true">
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
              <span className="home-flow-icon home-flow-icon-delivered">✓</span>
              <span className="home-flow-label">Destination</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default HomePage
