import { destinationPath } from '../paths'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { SignedDestination } from '../api/contracts'
import ListPagination from '../components/ListPagination'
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
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [next, setNext] = useState<string>()
  const listHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    getSignedDestinationList(cursors[cursors.length - 1], controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return
        if (response.length === 0 && cursors.length > 1) {
          setCursors((previous) => previous.slice(0, -1))
          return
        }

        setDestinations(response.slice(0, 15))
        setNext(response.length > 15 ? response[14].id : undefined)
        setListState('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setListState('error')
      })
    return () => controller.abort()
  }, [listRequest, cursors])

  function retryList() {
    listHeading.current?.focus()
    setListState('loading')
    setListRequest((current) => current + 1)
  }

  function handleNext(cursorId: string) {
    setListState('loading')
    setCursors((previous) => [...previous, cursorId])
  }

  function handlePrevious() {
    setListState('loading')
    setCursors((previous) => previous.slice(0, -1))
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
        {(destinations.length > 0 || cursors.length > 1 || next) && (
          <ListPagination
            label="Signed destinations pagination"
            page={cursors.length}
            loading={listState === 'loading'}
            canGoPrevious={cursors.length > 1}
            canGoNext={!!next && listState === 'ready'}
            onPrevious={handlePrevious}
            onNext={() => next && handleNext(next)}
          />
        )}
      </section>
    </main>
  )
}

export default SignedDestinationsPage
