export function deliveryPath(deliveryId: string) {
  return `/deliveries/${encodeURIComponent(deliveryId)}`
}

export function destinationPath(destinationId: string) {
  return `/destinations/${encodeURIComponent(destinationId)}`
}
