import { DeliveryStatusCode } from '../api/contracts'

const deliveryStatuses = {
  [DeliveryStatusCode.Failed]: { label: 'Failed', tone: 'failed' },
  [DeliveryStatusCode.Delivered]: { label: 'Delivered', tone: 'delivered' },
  [DeliveryStatusCode.InProgress]: {
    label: 'In progress',
    tone: 'in-progress',
  },
}

const historyDateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
})

const historyTimeFormat = new Intl.DateTimeFormat(undefined, {
  timeStyle: 'short',
})

export function DeliveryTimestamp({ timestamp }: { timestamp: string }) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp

  return (
    <time className="delivery-time" dateTime={timestamp}>
      <span>{historyDateFormat.format(date)}</span>
      <span>{historyTimeFormat.format(date)}</span>
    </time>
  )
}

export function DeliveryStatus({
  status,
  queued = false,
}: {
  status: DeliveryStatusCode
  queued?: boolean
}) {
  const { label, tone } = deliveryStatuses[status]
  return (
    <span className={`delivery-status ${queued ? 'in-progress' : tone}`}>
      {queued ? 'Queued' : label}
    </span>
  )
}
