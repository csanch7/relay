import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

interface CopyableValueProps {
  value: string
  label: string
  showLabel?: boolean
  children: ReactNode
}

export default function CopyableValue({
  value,
  label,
  showLabel = false,
  children,
}: CopyableValueProps) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'error'>(
    'idle',
  )

  useEffect(() => {
    if (status !== 'copied') return
    const timeout = window.setTimeout(() => setStatus('idle'), 2000)
    return () => window.clearTimeout(timeout)
  }, [status])

  async function copy() {
    if (status === 'copying') return
    setStatus('copying')
    try {
      await navigator.clipboard.writeText(value)
      setStatus('copied')
    } catch {
      setStatus('error')
    }
  }

  const copied = status === 'copied'

  return (
    <div className="copyable-value">
      {children}
      <button
        className={`button button-secondary copy-value-button${showLabel ? ' copy-value-button-labelled' : ''}`}
        type="button"
        aria-label={`Copy ${label}`}
        aria-disabled={status === 'copying' || undefined}
        title={`Copy ${label}`}
        data-copied={copied || undefined}
        onClick={copy}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {copied ? (
            <path d="m5 12 4 4L19 6" />
          ) : (
            <>
              <rect x="8" y="8" width="12" height="12" rx="2" />
              <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
            </>
          )}
        </svg>
        {showLabel && <span>{copied ? 'Copied' : 'Copy'}</span>}
      </button>
      <span className="visually-hidden" role="status">
        {copied && 'Copied to clipboard.'}
      </span>
      {status === 'error' && (
        <p className="copy-value-error form-error" role="alert">
          Copy failed. Select the value and copy it manually.
        </p>
      )}
    </div>
  )
}
