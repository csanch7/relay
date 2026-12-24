import { useState } from 'react'
import { Link } from 'react-router-dom'
import CopyableValue from '../components/CopyableValue'
import ConfirmationDialog from '../components/ConfirmationDialog'
import WorkspaceIcon from '../components/WorkspaceIcon'
import { rotateApiKey } from '../services/authService'

function SettingsPage() {
  const [apiKey, setApiKey] = useState<string>('')
  const [error, setError] = useState<string>('')
  const [isRotating, setIsRotating] = useState(false)
  const [confirmRotation, setConfirmRotation] = useState(false)

  async function handleRotateApiKey() {
    if (isRotating) return

    setError('')
    setApiKey('')
    setIsRotating(true)
    try {
      const response = await rotateApiKey()
      setApiKey(response.apiKey)
      setConfirmRotation(false)
    } catch {
      setError(
        'Unable to confirm rotation. Your previous key may have been revoked. Try again to obtain a new key.',
      )
    } finally {
      setIsRotating(false)
    }
  }
  return (
    <main className="workspace-page">
      <header className="page-heading">
        <h1>Settings</h1>
      </header>
      <div className="panel workspace-settings-list">
        <section
          className="workspace-settings-row"
          aria-labelledby="api-key-heading"
        >
          <header className="workspace-panel-heading">
            <div className="settings-panel-description">
              <h2 id="api-key-heading">API key</h2>
              <p id="rotate-api-key-help">
                Rotating immediately revokes your current key. Update any
                integrations that use it.
              </p>
            </div>
            <button
              className="button button-danger"
              type="button"
              aria-describedby="rotate-api-key-help"
              disabled={isRotating}
              aria-haspopup="dialog"
              onClick={() => {
                setError('')
                setConfirmRotation(true)
              }}
            >
              {isRotating ? 'Rotating…' : 'Rotate API key'}
            </button>
          </header>
          {apiKey && (
            <>
              <p className="form-success" role="status">
                API key rotated. Save the new key somewhere secure.
              </p>
              <div className="field" role="group" aria-labelledby="new-api-key">
                <p id="new-api-key">New API key</p>
                <CopyableValue key={apiKey} value={apiKey} label="API key">
                  <code className="destination-endpoint rotated-api-key">
                    {apiKey}
                  </code>
                </CopyableValue>
              </div>
            </>
          )}
        </section>

        <section
          className="workspace-settings-row"
          aria-labelledby="signed-destinations-heading"
        >
          <header className="workspace-panel-heading">
            <div className="settings-panel-description">
              <h2 id="signed-destinations-heading">Signed destinations</h2>
              <p>Review the signing information for your webhook endpoints.</p>
            </div>
            <Link className="button button-secondary" to="/signed-destinations">
              View endpoints
            </Link>
          </header>
        </section>

        <section
          className="workspace-settings-row"
          aria-labelledby="docs-heading"
        >
          <header className="workspace-panel-heading">
            <div className="settings-panel-description">
              <h2 id="docs-heading">Developer docs</h2>
              <p>Code examples and webhook verification.</p>
            </div>
            <Link
              className="button button-secondary"
              to="/docs"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open docs (opens in a new tab)"
            >
              Open docs
              <WorkspaceIcon name="external" />
            </Link>
          </header>
        </section>

        <section
          className="workspace-settings-row"
          aria-labelledby="support-heading"
        >
          <header className="workspace-panel-heading">
            <div className="settings-panel-description">
              <h2 id="support-heading">Support</h2>
              <p>Get help with your account, deliveries, or data.</p>
            </div>
            <Link className="button button-secondary" to="/support">
              Contact support
            </Link>
          </header>
        </section>
      </div>

      <ConfirmationDialog
        open={confirmRotation}
        title="Rotate API key?"
        confirmLabel="Rotate API key"
        pendingLabel="Rotating…"
        pending={isRotating}
        error={error}
        onConfirm={handleRotateApiKey}
        onDismiss={() => setConfirmRotation(false)}
      >
        <p>
          Your current API key will be revoked immediately. Any integrations
          using it will need the new key.
        </p>
        <p>Save the replacement key somewhere secure when it appears.</p>
      </ConfirmationDialog>
    </main>
  )
}

export default SettingsPage
