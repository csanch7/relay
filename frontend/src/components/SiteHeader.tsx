import { Link, NavLink } from 'react-router-dom'
import AuthButton from './AuthButton'
import RelayWordmark from './RelayWordmark'

export default function SiteHeader() {
  return (
    <header className="site-header">
      <nav className="app-nav" aria-label="Site">
        <Link to="/" className="app-nav-brand">
          <RelayWordmark />
        </Link>
        <div className="app-nav-actions">
          <NavLink className="button app-nav-docs" to="/docs">
            Docs
          </NavLink>
          <AuthButton />
        </div>
      </nav>
    </header>
  )
}
