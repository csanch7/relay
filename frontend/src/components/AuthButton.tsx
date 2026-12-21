import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { signOut } from '../services/authService'
import { LoadingStatus, Skeleton } from './Skeleton'

export default function AuthButton() {
  const navigate = useNavigate()
  const { authenticated, isCheckingSession, markSignedOut } = useAuth()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)

  async function handleSignOut() {
    if (isSigningOut) return
    setSignOutError(false)
    setIsSigningOut(true)
    try {
      await signOut()
      markSignedOut()
      navigate('/login', { replace: true })
    } catch {
      setSignOutError(true)
    } finally {
      setIsSigningOut(false)
    }
  }

  if (isCheckingSession)
    return (
      <>
        <LoadingStatus>Checking session…</LoadingStatus>
        <Skeleton width="5rem" height="2.375rem" />
      </>
    )

  if (!authenticated) {
    return (
      <Link className="button button-secondary" to="/login">
        Sign in
      </Link>
    )
  }

  return (
    <div className="account-action">
      <button
        type="button"
        className="button button-secondary"
        onClick={handleSignOut}
        disabled={isSigningOut}
      >
        {isSigningOut ? 'Signing out…' : 'Sign out'}
      </button>
      {signOutError && (
        <p className="form-error" role="alert">
          Unable to sign out. Try again.
        </p>
      )}
    </div>
  )
}
