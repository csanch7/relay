import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, NavLink, Outlet, useMatch } from 'react-router-dom'
import AuthButton from './AuthButton'
import RelayWordmark from './RelayWordmark'

function WorkspaceLinks({ onNavigate }: { onNavigate?: () => void }) {
  const docs = useMatch('/docs')
  const signedDestinations = useMatch('/signed-destinations')
  const inSettings = docs !== null || signedDestinations !== null

  return (
    <nav className="workspace-nav" aria-label="Workspace">
      <NavLink to="/overview" end onClick={onNavigate}>
        Overview
      </NavLink>
      <NavLink to="/destinations" onClick={onNavigate}>
        Destinations
      </NavLink>
      <NavLink to="/deliveries" onClick={onNavigate}>
        Deliveries
      </NavLink>
      <NavLink
        to="/settings"
        className={inSettings ? 'section-current' : undefined}
        onClick={onNavigate}
      >
        Settings
      </NavLink>
    </nav>
  )
}

export default function WorkspaceLayout({
  children,
}: {
  children?: ReactNode
}) {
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
      <aside className="workspace-sidebar" aria-label="Relay workspace">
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
            Menu
          </button>
        </div>
        <div className="workspace-desktop-links">
          <WorkspaceLinks />
        </div>
        <div className="workspace-account">
          <AuthButton />
        </div>
      </aside>

      <div className="workspace-content">{children ?? <Outlet />}</div>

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
            <button type="button" className="button" onClick={closeMenu}>
              Close
            </button>
          </div>
          <WorkspaceLinks onNavigate={closeMenu} />
        </div>
      </dialog>
    </div>
  )
}
