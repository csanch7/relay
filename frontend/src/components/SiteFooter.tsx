import { Link } from 'react-router-dom'

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <nav aria-label="Support and policies">
        <Link to="/support">Support</Link>
        <Link to="/privacy">Privacy and retention</Link>
      </nav>
    </footer>
  )
}
