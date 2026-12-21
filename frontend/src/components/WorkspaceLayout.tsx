import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useMatch } from 'react-router-dom'
import AuthButton from './AuthButton'
import RelayWordmark from './RelayWordmark'
import WorkspaceIcon from './WorkspaceIcon'

function WorkspaceLinks({ onNavigate }: { onNavigate?: () => void }) {
  const signedDestinations = useMatch('/signed-destinations')

  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <NavLink to="/overview" end onClick={onNavigate}>
        <WorkspaceIcon name="overview" />
        Overview
      </NavLink>
      <NavLink to="/destinations" onClick={onNavigate}>
        <WorkspaceIcon name="destinations" />
        Destinations
      </NavLink>
      <NavLink to="/deliveries" onClick={onNavigate}>
        <WorkspaceIcon name="deliveries" />
        Deliveries
      </NavLink>
      <div className="workspace-nav-divider" aria-hidden="true" />
      <NavLink
        to="/settings"
        className={signedDestinations ? 'section-current' : undefined}
        onClick={onNavigate}
      >
        <WorkspaceIcon name="settings" />
        Settings
      </NavLink>
      <Link
        className="workspace-docs-link"
        to="/docs"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Developer docs (opens in a new tab)"
        onClick={onNavigate}
      >
        <WorkspaceIcon name="docs" />
        Developer docs
        <WorkspaceIcon name="external" />
      </Link>
    </nav>
  )
}

export default function WorkspaceLayout() {
  const drawer = useRef<HTMLDialogElement>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 56rem)')
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) drawer.current?.close()
    }
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function closeMenu() {
    drawer.current?.close()
  }

  function openMenu() {
    if (!drawer.current || drawer.current.open) return
    drawer.current.showModal()
    setIsMenuOpen(true)
  }

  return (
    <div className="workspace-layout">
      <header className="workspace-topbar">
        <div className="workspace-sidebar-heading">
          <Link to="/" className="workspace-brand">
            <RelayWordmark />
          </Link>
          <button
            type="button"
            className="button workspace-menu-button"
            aria-expanded={isMenuOpen}
            aria-controls="workspace-menu"
            aria-haspopup="dialog"
            onClick={openMenu}
          >
            <WorkspaceIcon name="menu" />
            Menu
          </button>
        </div>
        <div className="workspace-account">
          <AuthButton />
        </div>
      </header>

      <aside className="workspace-sidebar" aria-label="Relay workspace">
        <div className="workspace-desktop-links">
          <WorkspaceLinks />
        </div>
      </aside>

      <div className="workspace-content">
        <Outlet />
      </div>

      <dialog
        ref={drawer}
        className="workspace-drawer"
        id="workspace-menu"
        aria-label="Workspace menu"
        onClose={() => setIsMenuOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeMenu()
        }}
      >
        <div className="workspace-drawer-content">
          <div className="workspace-drawer-heading">
            <Link to="/" className="workspace-brand" onClick={closeMenu}>
              <RelayWordmark />
            </Link>
            <button
              type="button"
              className="button workspace-close-button"
              aria-label="Close menu"
              onClick={closeMenu}
            >
              <WorkspaceIcon name="close" />
            </button>
          </div>
          <WorkspaceLinks onNavigate={closeMenu} />
        </div>
      </dialog>
    </div>
  )
}
