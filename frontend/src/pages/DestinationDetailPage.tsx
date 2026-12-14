import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getDestination } from '../services/destinationService'

function DestinationDetails({ id }: { id: string }) {
  const [destination, setDestination] = useState<
    { url: string } | 'loading' | 'error'
  >('loading')

  useEffect(() => {
    const controller = new AbortController()
    getDestination(id, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) setDestination(response)
      })
      .catch(() => {
        if (!controller.signal.aborted) setDestination('error')
      })

    return () => controller.abort()
  }, [id])

  return (
    <main className="workspace-page">
      <nav className="workspace-breadcrumb" aria-label="Breadcrumb">
        <Link to="/destinations">Destinations</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Destination</span>
      </nav>
      <header className="workspace-heading">
        <div className="page-heading">
          <h1>Destination</h1>
        </div>
      </header>
      <section
        className="panel workspace-panel destination-detail"
        aria-labelledby="endpoint-details"
      >
        <h2 id="endpoint-details">Endpoint URL</h2>
        {destination === 'loading' ? (
          <p className="content-state content-state-loading" role="status">
            Loading destination…
          </p>
        ) : destination === 'error' ? (
          <p className="content-state content-state-error" role="alert">
            Unable to load the destination URL.
          </p>
        ) : (
          <code className="destination-endpoint">{destination.url}</code>
        )}
      </section>
    </main>
  )
}

function DestinationDetailPage() {
  const { id } = useParams()
  return id ? <DestinationDetails key={id} id={id} /> : null
}

export default DestinationDetailPage
