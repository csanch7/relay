export function deliveryPath(deliveryId: string) {
  return `/deliveries/${encodeURIComponent(deliveryId)}`
}
