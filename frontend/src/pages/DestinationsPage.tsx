import { isAxiosError } from 'axios'
import { useEffect, useRef, useState } from 'react'
import type { CreateDestinationResponse, Destination } from '../api/contracts'
import CopyableValue from '../components/CopyableValue'
import ConfirmationDialog from '../components/ConfirmationDialog'
import ListPagination from '../components/ListPagination'
import SearchField from '../components/SearchField'
import DestinationListSkeleton from '../components/DestinationListSkeleton'
import { LoadingStatus } from '../components/Skeleton'
import WorkspaceIcon from '../components/WorkspaceIcon'
import {
  createDestination,
  archiveDestination,
  getDestinationList,
  toggleDestinationActivity,
} from '../services/destinationService'
import { useDebouncedValue } from '../hooks/useDebouncedValue'

function DestinationsPage() {
  const [destinations, setDestinations] = useState<Destination[]>([])
  const [created, setCreated] = useState<CreateDestinationResponse | null>(null)
  const [url, setUrl] = useState('')
  const [searchText, setSearchText] = useState('')
  const debouncedSearchText = useDebouncedValue(searchText.trim())
  const [listSearchText, setListSearchText] = useState(debouncedSearchText)
  const [eventType, setEventType] = useState('')
  const [formError, setFormError] = useState('')
  const [activityErrorId, setActivityErrorId] = useState<string | null>(null)
  const [archiveError, setArchiveError] = useState('')
  const [archiveMessage, setArchiveMessage] = useState('')
  const [archiveTarget, setArchiveTarget] = useState<Destination | null>(null)
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  )
  const [listRequest, setListRequest] = useState(0)
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [next, setNext] = useState<string>()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [archivingId, setArchivingId] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  const createDialog = useRef<HTMLDialogElement>(null)
  const dialogHeading = useRef<HTMLHeadingElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)
  const eventTypeInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  if (listSearchText !== debouncedSearchText) {
    setListSearchText(debouncedSearchText)
    setCursors([undefined])
    setNext(undefined)
    setListState('loading')
  }

  useEffect(() => {
    const controller = new AbortController()
    getDestinationList(
      cursors[cursors.length - 1],
      listSearchText,
      controller.signal,
    )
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
  }, [listRequest, cursors, listSearchText])

  useEffect(() => {
    if (created) dialogHeading.current?.focus()
  }, [created])

  function openCreateDialog() {
    createDialog.current?.showModal()
    urlInput.current?.focus()
  }

  function handleCreateDialogClose() {
    setCreated(null)
    setFormError('')
    createButton.current?.focus()
  }

  function reloadList() {
    setListState('loading')
    setListRequest((current) => current + 1)
  }

  function retryList() {
    heading.current?.focus()
    reloadList()
  }

  function handleNext(cursorId: string) {
    setListState('loading')
    setCursors((previous) => [...previous, cursorId])
  }

  function handlePrevious() {
    setListState('loading')
    setCursors((previous) => previous.slice(0, -1))
  }

  async function handleArchive() {
    if (!archiveTarget) return
    const destinationId = archiveTarget.id
    if (archivingId !== null || updatingId === destinationId) return

    setArchiveError('')
    setArchiveMessage('')
    setArchivingId(destinationId)
    try {
      await archiveDestination(destinationId)

      setDestinations((current) =>
        current.filter((destination) => destination.id !== destinationId),
      )
      setArchiveMessage('Destination archived.')
      setArchiveTarget(null)
      reloadList()
    } catch {
      setArchiveError('Unable to archive the destination. Try again.')
    } finally {
      setArchivingId(null)
    }
  }

  async function handleSubmission(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting || listState === 'loading') return

    setFormError('')
    const destinationUrl = url.trim()

    if (!destinationUrl) {
      setFormError('Enter an endpoint URL.')
      urlInput.current?.focus()
      return
    }
    if (destinationUrl.length > 2048) {
      setFormError('The endpoint URL must be 2,048 characters or fewer.')
      urlInput.current?.focus()
      return
    }
    if (!eventType.trim()) {
      setFormError('Enter an event type.')
      eventTypeInput.current?.focus()
      return
    }
    if (
      eventType.length > 128 ||
      !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/.test(eventType)
    ) {
      setFormError('Enter a valid event type.')
      eventTypeInput.current?.focus()
      return
    }

    setIsSubmitting(true)
    try {
      const destination = await createDestination({
        url: destinationUrl,
        eventType,
      })
      setCreated(destination)
      reloadList()
      setUrl('')
      setEventType('')
    } catch (error) {
      if (
        isAxiosError<{ detail?: string }>(error) &&
        error.response?.status === 429
      ) {
        setFormError(
          error.response.data?.detail ?? 'Destination limit reached.',
        )
        return
      }
      const validationErrors = isAxiosError<{
        errors?: { url?: string[]; eventType?: string[] }
      }>(error)
        ? error.response?.data?.errors
        : undefined
      if (validationErrors?.eventType?.[0]) {
        setFormError(validationErrors.eventType[0])
        eventTypeInput.current?.focus()
      } else {
        const urlError = validationErrors?.url?.[0]
        setFormError(urlError ?? 'Unable to add the destination. Try again.')
        if (urlError) urlInput.current?.focus()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleActivityChange(id: string) {
    if (updatingId !== null || archivingId === id || listState === 'loading')
      return

    setActivityErrorId(null)
    setUpdatingId(id)
    try {
      const response = await toggleDestinationActivity(id)
      setDestinations((current) =>
        current.map((destination) =>
          destination.id === id
            ? { ...destination, isActive: response.isActive }
            : destination,
        ),
      )
    } catch {
      setActivityErrorId(id)
    } finally {
      setUpdatingId(null)
    }
  }

  const isMutating = isSubmitting || archivingId !== null || updatingId !== null

  return (
    <main className="workspace-page">
      <header className="workspace-heading">
        <div className="page-heading">
          <h1 ref={heading} tabIndex={-1}>
            Destinations
          </h1>
        </div>
        <button
          className="button button-primary"
          type="button"
          ref={createButton}
          aria-haspopup="dialog"
          onClick={openCreateDialog}
        >
          <WorkspaceIcon name="add" />
          Add destination
        </button>
      </header>
      <dialog
        className="panel destination-dialog"
        ref={createDialog}
        aria-labelledby="add-destination"
        onCancel={(event) => {
          if (isSubmitting) event.preventDefault()
        }}
        onClose={handleCreateDialogClose}
      >
        <h2 id="add-destination" ref={dialogHeading} tabIndex={-1}>
          {created ? 'Destination added' : 'Add destination'}
        </h2>
        {created ? (
          <div className="destination-secret">
            <p>
              Save this signing secret to verify webhook signatures for{' '}
              <strong>{created.eventType}</strong>.
            </p>
            <CopyableValue value={created.signingSecret} label="signing secret">
              <code className="destination-endpoint">
                {created.signingSecret}
              </code>
            </CopyableValue>
            <div className="destination-dialog-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={() => createDialog.current?.close()}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={handleSubmission}>
            <div className="field">
              <label htmlFor="urlInput">Endpoint URL</label>
              <input
                ref={urlInput}
                id="urlInput"
                type="url"
                value={url}
                placeholder="https://example.com/webhook"
                aria-describedby="endpoint-url-help"
                required
                onChange={(event) => setUrl(event.target.value)}
              />
              <small className="field-help" id="endpoint-url-help">
                Up to 2,048 characters.
              </small>
            </div>
            <div className="field">
              <label htmlFor="eventTypeInput">Event type</label>
              <input
                ref={eventTypeInput}
                id="eventTypeInput"
                type="text"
                value={eventType}
                placeholder="order.created"
                aria-describedby="event-type-help"
                autoCapitalize="none"
                spellCheck={false}
                required
                onChange={(event) => setEventType(event.target.value)}
              />
              <small className="field-help" id="event-type-help">
                Use two or more dot-separated segments, like order.created.
                Lowercase letters, numbers, underscores and hyphens only, up to
                128 characters.
              </small>
            </div>
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="destination-dialog-actions">
              <button
                className="button button-secondary"
                type="button"
                disabled={isSubmitting}
                onClick={() => createDialog.current?.close()}
              >
                Cancel
              </button>
              <button
                className="button button-primary"
                type="submit"
                disabled={listState === 'loading' || isSubmitting}
              >
                {isSubmitting ? 'Adding…' : 'Add destination'}
              </button>
            </div>
          </form>
        )}
      </dialog>

      <ConfirmationDialog
        open={archiveTarget !== null}
        title="Archive destination?"
        confirmLabel="Archive destination"
        pendingLabel="Archiving…"
        pending={archivingId !== null}
        error={archiveError}
        onConfirm={handleArchive}
        onDismiss={() => setArchiveTarget(null)}
        onClosed={() => {
          if (archiveMessage) createButton.current?.focus()
        }}
      >
        {archiveTarget && (
          <div className="confirmation-target">
            <p>{archiveTarget.url}</p>
            <code>{archiveTarget.eventType}</code>
          </div>
        )}
        <p>
          Relay will stop sending new deliveries to this endpoint. Pending
          deliveries may be marked failed, including those waiting for a retry.
        </p>
      </ConfirmationDialog>

      <section className="panel workspace-list-panel destination-saved">
        <div className="workspace-list-toolbar">
          <div role="search" aria-label="Destination filters">
            <SearchField
              id="searchTextInput"
              label="Search destinations"
              value={searchText}
              placeholder="Event type or endpoint URL"
              onChange={setSearchText}
            />
          </div>
        </div>
        {listState === 'loading' && destinations.length === 0 && (
          <LoadingStatus>Loading destinations…</LoadingStatus>
        )}
        {listState === 'loading' && destinations.length === 0 && (
          <DestinationListSkeleton />
        )}
        {listState === 'error' && (
          <div className="content-state content-state-error">
            <p role="alert">Unable to load saved destinations.</p>
            <button
              className="button button-secondary"
              type="button"
              onClick={retryList}
            >
              Try again
            </button>
          </div>
        )}
        <p className="form-success" role="status">
          {archiveMessage}
        </p>
        {listState === 'ready' &&
          destinations.length === 0 &&
          (listSearchText ? (
            <div className="content-state">
              <p className="state-title">No matching destinations</p>
              <p>Try a different event type or endpoint URL.</p>
            </div>
          ) : (
            <p className="content-state">No destinations yet.</p>
          ))}
        {destinations.length > 0 && (
          <div>
            <div className="destination-list-columns" aria-hidden="true">
              <span>Endpoint</span>
              <span>Status</span>
            </div>
            <ul
              className="destination-list"
              aria-label="Saved destinations"
              aria-busy={listState === 'loading'}
            >
              {destinations.map((destination) => (
                <li key={destination.id}>
                  <div className="destination-list-info">
                    <span className="destination-list-url">
                      {destination.url}
                    </span>
                    <code>{destination.eventType}</code>
                  </div>

                  <button
                    className="destination-activity"
                    type="button"
                    role="switch"
                    aria-checked={destination.isActive}
                    aria-label={`Active status for ${destination.url} (${destination.eventType})`}
                    aria-disabled={
                      updatingId !== null ||
                      archivingId === destination.id ||
                      listState === 'loading' ||
                      undefined
                    }
                    onClick={() => handleActivityChange(destination.id)}
                  >
                    <span
                      className="destination-activity-track"
                      aria-hidden="true"
                    />
                    {updatingId === destination.id
                      ? 'Saving…'
                      : destination.isActive
                        ? 'Active'
                        : 'Inactive'}
                  </button>

                  <button
                    className="button button-danger"
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={`Archive ${destination.url} for ${destination.eventType}`}
                    aria-disabled={
                      archivingId !== null ||
                      updatingId === destination.id ||
                      listState === 'loading' ||
                      undefined
                    }
                    onClick={() => {
                      if (
                        archivingId !== null ||
                        updatingId === destination.id ||
                        listState === 'loading'
                      )
                        return
                      setArchiveError('')
                      setArchiveMessage('')
                      setArchiveTarget(destination)
                    }}
                  >
                    {archivingId === destination.id ? 'Archiving…' : 'Archive'}
                  </button>
                  {activityErrorId === destination.id && (
                    <p className="form-error" role="alert">
                      Couldn't update this destination's status. Try again.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(destinations.length > 0 || cursors.length > 1 || next) && (
          <ListPagination
            label="Destinations pagination"
            page={cursors.length}
            loading={listState === 'loading'}
            canGoPrevious={cursors.length > 1 && !isMutating}
            canGoNext={!!next && listState === 'ready' && !isMutating}
            onPrevious={handlePrevious}
            onNext={() => next && handleNext(next)}
          />
        )}
      </section>
    </main>
  )
}

export default DestinationsPage
