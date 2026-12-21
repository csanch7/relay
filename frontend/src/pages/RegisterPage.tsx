import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import CopyableValue from '../components/CopyableValue'
import { registerAccount } from '../services/authService'

const passwordSpecialCharacters = '!@#$%^&*()_-+=[{]};:,.?'

function RegisterPage() {
  const [error, setError] = useState('')
  const [email, setEmail] = useState('')
  const emailInput = useRef<HTMLInputElement>(null)
  const [password, setPassword] = useState('')
  const [passwordFocused, setPasswordFocused] = useState(false)
  const passwordInput = useRef<HTMLInputElement>(null)
  const [apiKey, setApiKey] = useState('')
  const keyHeading = useRef<HTMLHeadingElement>(null)
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const passwordRules = [
    { label: 'At least 12 characters', valid: password.length >= 12 },
    { label: 'At most 256 characters', valid: password.length <= 256 },
    { label: 'One uppercase letter', valid: /[A-Z]/.test(password) },
    { label: 'One lowercase letter', valid: /[a-z]/.test(password) },
    { label: 'One number', valid: /[0-9]/.test(password) },
    {
      label: 'One special character',
      valid: [...password].some((character) =>
        passwordSpecialCharacters.includes(character),
      ),
    },
  ]
  const passwordIsValid = passwordRules.every((rule) => rule.valid)

  async function registerFromSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) return
    setError('')
    if (!passwordIsValid) {
      setError(
        password.length > 256
          ? 'Password must be 256 characters or fewer.'
          : 'Password does not meet the requirements.',
      )
      passwordInput.current?.focus()
      return
    }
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
      const validationErrors = axios.isAxiosError<{
        errors?: { email?: string[]; password?: string[] }
      }>(error)
        ? error.response?.data?.errors
        : undefined
      if (validationErrors?.email?.[0]) {
        setError(validationErrors.email[0])
        emailInput.current?.focus()
      } else if (validationErrors?.password?.[0]) {
        setError(validationErrors.password[0])
        passwordInput.current?.focus()
      } else if (axios.isAxiosError(error) && error.response?.status === 409) {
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
      <main className="page api-key-page">
        <section className="panel page-section api-key-confirmation">
          <header className="page-heading">
            <h1 ref={keyHeading} tabIndex={-1}>
              Your API key
            </h1>
            <p id="api-key-instructions">
              Save this key somewhere secure before continuing.
            </p>
          </header>
          <div className="form-stack">
            <div className="field">
              <label htmlFor="api-key">API key</label>
              <CopyableValue value={apiKey} label="API key" showLabel>
                <textarea
                  id="api-key"
                  className="api-key"
                  value={apiKey}
                  rows={3}
                  readOnly
                  spellCheck={false}
                  aria-describedby="api-key-instructions"
                />
              </CopyableValue>
            </div>
          </div>
          <Link className="button button-primary" to="/login">
            Continue to sign in
          </Link>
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
              ref={emailInput}
              id="inptEmail"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              required
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <div className="field password-field">
            <label htmlFor="inptPassword">Password</label>
            <input
              ref={passwordInput}
              id="inptPassword"
              type="password"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={() => setPasswordFocused(true)}
              onBlur={() => setPasswordFocused(false)}
              aria-describedby={
                passwordFocused ? 'password-requirements' : undefined
              }
              aria-invalid={password.length > 0 && !passwordIsValid}
              data-valid={passwordIsValid ? true : undefined}
            />
            {passwordFocused && (
              <ul className="password-rules" id="password-requirements">
                {passwordRules.map((rule) => (
                  <li key={rule.label} data-valid={rule.valid}>
                    <span aria-hidden="true" className="password-rule-icon">
                      {rule.valid ? '✓' : '•'}
                    </span>
                    {rule.label}
                    <span className="visually-hidden">
                      {rule.valid ? ' (met)' : ' (not met)'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
