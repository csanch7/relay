import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import CopyableValue from '../components/CopyableValue'
import { registerAccount } from '../services/authService'

function RegisterPage() {
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [apiKey, setApiKey] = useState('')
  const keyHeading = useRef<HTMLHeadingElement>(null)
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function registerFromSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return
    setError('')
    if (password !== confirmPassword) {
      setError('Passwords must match.')
      return
    }
    setIsSubmitting(true)

    try {
      const response = await registerAccount({ email, password })
      if (response?.apiKey) {
        setApiKey(response.apiKey)
      } else {
        setError('Unable to create your account. Please try again.')
      }
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 409) {
        setError('An account with that email already exists.')
      } else {
        setError('Unable to create your account. Please try again.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  useEffect(() => {
    if (apiKey) keyHeading.current?.focus()
  }, [apiKey])

  if (apiKey) {
    return (
      <main className="page page-narrow shell">
        <section className="panel page-section">
          <header className="page-heading">
            <h1 ref={keyHeading} tabIndex={-1}>
              Your API key
            </h1>
            <p>Save this key somewhere secure before continuing.</p>
          </header>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="api-key">API key</label>
              <CopyableValue value={apiKey} label="API key">
                <textarea
                  id="api-key"
                  className="api-key"
                  value={apiKey}
                  rows={3}
                  readOnly
                  spellCheck={false}
                />
              </CopyableValue>
            </div>
          </div>
          <p className="form-footer">
            <Link to="/login">Continue to sign in</Link>
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="page page-narrow shell">
      <section className="panel page-section">
        <header className="page-heading">
          <h1>Create an account</h1>
        </header>
        <form className="form-stack" onSubmit={registerFromSubmit}>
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
              autoComplete="new-password"
              required
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="field" htmlFor="inptConfirmPassword">
            Confirm password
            <input
              id="inptConfirmPassword"
              type="password"
              autoComplete="new-password"
              required
              onChange={(e) => setConfirmPassword(e.target.value)}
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
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className="form-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  )
}

export default RegisterPage
