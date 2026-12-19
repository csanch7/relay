import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { signIn } from '../services/authService'

function LoginPage() {
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const { refreshSession } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  async function submitLogin(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return
    setError('')
    if (email.length > 254 || password.length > 256) {
      setError(
        'Email must be 254 characters or fewer and password must be 256 characters or fewer.',
      )
      return
    }
    setIsSubmitting(true)

    try {
      await signIn(email, password)
      const session = await refreshSession()
      if (!session.authenticated) {
        setError('Unable to start your session. Please try again.')
        return
      }

      navigate(location.state?.from ?? '/overview', { replace: true })
    } catch {
      setError(
        'Unable to sign in. Check your email and password and try again.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="page page-narrow shell">
      <section className="panel page-section">
        <header className="page-heading">
          <h1>Sign in</h1>
        </header>
        <form className="form-stack" onSubmit={submitLogin}>
          <label className="field" htmlFor="inptEmail">
            Email
            <input
              id="inptEmail"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              required
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field" htmlFor="inptPassword">
            Password
            <input
              id="inptPassword"
              type="password"
              autoComplete="current-password"
              required
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="button button-primary"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="form-footer">
          New to Relay? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  )
}

export default LoginPage
