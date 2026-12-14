import { destinationPath } from '../paths'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { SignedDestination } from '../api/contracts'
import { getSignedDestinationList } from '../services/destinationService'

function SigningSecret({ value }: { value: string }) {
  const [visibility, setVisibility] = useState<'initial' | 'shown' | 'hidden'>(
    'initial',
  )

  if (visibility === 'shown') {
    return (
      <div className="destination-endpoint signed-destination-value">
        <code>{value}</code>
        <button
          className="button button-secondary signed-destination-hide"
          type="button"
          aria-label="Hide encrypted signing secret"
          autoFocus
          onClick={() => setVisibility('hidden')}
        >
          Hide
        </button>
      </div>
    )
  }

  return (
    <button
      className="button button-secondary signed-destination-reveal"
      type="button"
      autoFocus={visibility === 'hidden'}
      onClick={() => setVisibility('shown')}
    >
      Show encrypted signing secret
    </button>
  )
}

function SignedDestinationsPage() {
  const [destinations, setDestinations] = useState<SignedDestination[]>([])
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  )
  const [listRequest, setListRequest] = useState(0)
  const listHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    getSignedDestinationList(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return
        setDestinations(response)
        setListState('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setListState('error')
      })
    return () => controller.abort()
  }, [listRequest])

  function retryList() {
    listHeading.current?.focus()
    setListState('loading')
    setListRequest((current) => current + 1)
  }

  return (
    <main className="workspace-page">
      <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
        <Link to="/settings">Settings</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Signed destinations</span>
      </nav>
      <header className="workspace-heading">
        <div className="page-heading">
          <h1>Signed destinations</h1>
          <p>Review the signing information for your webhook endpoints.</p>
        </div>
      </header>
      <section
        className="panel workspace-panel signed-destinations"
        aria-labelledby="signed-endpoints"
      >
        <header className="workspace-panel-heading">
          <h2 id="signed-endpoints" ref={listHeading} tabIndex={-1}>
            Endpoints
          </h2>
          {listState === 'ready' && destinations.length > 0 && (
            <p>
              {destinations.length}{' '}
              {destinations.length === 1 ? 'endpoint' : 'endpoints'}
            </p>
          )}
        </header>
        {listState === 'loading' && (
          <p className="content-state content-state-loading" role="status">
            Loading signed destinations…
          </p>
        )}
        {listState === 'error' && (
          <div className="content-state content-state-error">
            <p role="alert">Unable to load signed destinations.</p>
            <button
              className="button button-secondary"
              type="button"
              onClick={retryList}
            >
              Try again
            </button>
          </div>
        )}
        {listState === 'ready' && destinations.length === 0 && (
          <div className="content-state">
            <p>No signed destinations yet.</p>
            <Link to="/destinations">Manage destinations</Link>
          </div>
        )}
        {destinations.length > 0 && (
          <ul
            className="signed-destination-list"
            aria-labelledby="signed-endpoints"
          >
            {destinations.map((destination) => (
              <li key={destination.id}>
                <div className="destination-list-info">
                  <Link to={destinationPath(destination.id)}>
                    {destination.url}
                  </Link>
                  <code>{destination.eventType}</code>
                </div>
                <SigningSecret value={destination.encryptedSigningSecret} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}

export default SignedDestinationsPage
