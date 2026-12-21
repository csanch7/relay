import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

interface ConfirmationDialogProps {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  pendingLabel: string
  pending: boolean
  error: string
  onConfirm: () => void
  onDismiss: () => void
  onClosed?: () => void
}

export default function ConfirmationDialog({
  open,
  title,
  children,
  confirmLabel,
  pendingLabel,
  pending,
  error,
  onConfirm,
  onDismiss,
  onClosed,
}: ConfirmationDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const element = dialog.current
    if (open && !element?.open) {
      element?.showModal()
      cancel.current?.focus()
    } else if (!open && element?.open) {
      element.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialog}
      className="panel destination-dialog confirmation-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-busy={pending}
      onCancel={(event) => {
        event.preventDefault()
        if (!pending) onDismiss()
      }}
      onClose={onClosed}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="confirmation-description" id={descriptionId}>
        {children}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="destination-dialog-actions">
        <button
          ref={cancel}
          className="button button-secondary"
          type="button"
          disabled={pending}
          onClick={onDismiss}
        >
          Cancel
        </button>
        <button
          className="button button-danger confirmation-submit"
          type="button"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? pendingLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
