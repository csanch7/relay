import { Link } from 'react-router-dom'
import AuthButton from './AuthButton'
import RelayWordmark from './RelayWordmark'

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="app-nav shell">
        <Link to="/" className="app-nav-brand">
          <RelayWordmark />
        </Link>
        <AuthButton />
      </div>
    </header>
  )
}
