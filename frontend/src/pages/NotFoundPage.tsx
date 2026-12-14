import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './NotFoundPage.css'

function NotFoundPage() {
  const { authenticated } = useAuth()

  return (
    <main className="not-found-page">
      <div className="not-found-copy">
        <h1>Page not found</h1>
        <p>
          The page you’re looking for may have moved, or the address may be
          incorrect.
        </p>
        <Link
          className="button button-primary not-found-link"
          to={authenticated ? '/overview' : '/'}
        >
          <span aria-hidden="true">←</span>
          {authenticated ? 'Back to overview' : 'Back to home'}
        </Link>
      </div>

      <div className="not-found-art" aria-hidden="true">
        <span className="not-found-code">404</span>
        <div className="not-found-route">
          <span className="not-found-packet" />
          <span className="not-found-route-line" />
          <span className="not-found-route-end">×</span>
        </div>
      </div>
    </main>
  )
}

export default NotFoundPage
