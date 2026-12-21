import type { ReactNode } from 'react'

export function Skeleton({
  width = '100%',
  height = '1em',
  className = '',
}: {
  width?: string
  height?: string
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      className={`skeleton ${className}`}
      style={{ width, height }}
    />
  )
}

export function LoadingStatus({ children }: { children: ReactNode }) {
  return (
    <span className="visually-hidden" role="status">
      {children}
    </span>
  )
}

export function SkeletonRows({
  children,
  count = 4,
  className = '',
}: {
  children: ReactNode
  count?: number
  className?: string
}) {
  return Array.from({ length: count }, (_, index) => (
    <tr key={index} className={`skeleton-row ${className}`} aria-hidden="true">
      {children}
    </tr>
  ))
}
