import type { ReactNode } from 'react'

type IconName =
  | 'overview'
  | 'destinations'
  | 'deliveries'
  | 'settings'
  | 'docs'
  | 'menu'
  | 'close'
  | 'add'
  | 'refresh'
  | 'external'

const shapes: Record<IconName, ReactNode> = {
  overview: (
    <>
      <rect x="3.5" y="4" width="17" height="16" rx="2" />
      <path d="M3.5 9h17M10 9v11" />
    </>
  ),
  destinations: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="m8.2 10.9 7.6-3.8m-7.6 6 7.6 3.8" />
    </>
  ),
  deliveries: (
    <>
      <path d="M5 5.5h14v13H5zm4 4h6m-6 4h4" />
      <path d="M2.5 9v7m19-7v7" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h4m4 0h8M4 12h10m4 0h2M4 18h2m4 0h10" />
      <circle cx="10" cy="6" r="2" />
      <circle cx="16" cy="12" r="2" />
      <circle cx="8" cy="18" r="2" />
    </>
  ),
  docs: (
    <>
      <path d="M12 6.5a7 7 0 0 0-8.5-1v13a7 7 0 0 1 8.5 1 7 7 0 0 1 8.5-1v-13a7 7 0 0 0-8.5 1Z" />
      <path d="M12 6.5v13" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  add: <path d="M12 5v14M5 12h14" />,
  external: <path d="m7 17 10-10M9 7h8v8" />,
  refresh: (
    <path d="M19 10a7 7 0 0 0-12-4L4 9m0 0V4m0 5h5m-4 5a7 7 0 0 0 12 4l3-3m0 0v5m0-5h-5" />
  ),
}

export default function WorkspaceIcon({ name }: { name: IconName }) {
  return (
    <svg
      className="workspace-icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shapes[name]}
    </svg>
  )
}
