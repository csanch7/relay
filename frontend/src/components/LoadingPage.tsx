import RelayWordmark from './RelayWordmark'
import { LoadingStatus, Skeleton } from './Skeleton'

function LoadingPage() {
  return (
    <>
      <LoadingStatus>Gathering your information...</LoadingStatus>
      <div
        className="workspace-layout workspace-loading-page"
        aria-hidden="true"
      >
        <header className="workspace-topbar">
          <div className="workspace-sidebar-heading">
            <div className="workspace-brand">
              <RelayWordmark />
            </div>
            <span className="workspace-loading-menu">
              <Skeleton width="4rem" height="2.75rem" />
            </span>
          </div>
          <Skeleton width="5.25rem" height="2.375rem" />
        </header>
        <aside className="workspace-sidebar">
          <div className="workspace-nav">
            {['5rem', '6rem', '5.5rem', '4rem', '7rem'].map((width, index) => (
              <div key={width}>
                {index === 3 && <div className="workspace-nav-divider" />}
                <div className="workspace-loading-nav-item">
                  <Skeleton width="1.125rem" height="1.125rem" />
                  <Skeleton width={width} />
                </div>
              </div>
            ))}
          </div>
        </aside>
        <div className="workspace-content">
          <main className="workspace-page">
            <div className="workspace-heading">
              <Skeleton width="10rem" height="2.1rem" />
              <Skeleton width="6rem" height="2.375rem" />
            </div>
            <div className="panel workspace-panel">
              <Skeleton width="10rem" />
              <div className="overview-metrics">
                {[1, 2, 3].map((metric) => (
                  <div className="skeleton-lines" key={metric}>
                    <Skeleton width="75%" height="0.875rem" />
                    <Skeleton width="55%" height="1.625rem" />
                  </div>
                ))}
              </div>
            </div>
            <div className="panel workspace-panel">
              <Skeleton width="9rem" />
              <ul className="status-events-list skeleton-list">
                {[1, 2, 3, 4].map((row) => (
                  <li key={row}>
                    <div className="skeleton-lines">
                      <Skeleton width="35%" />
                      <Skeleton width="70%" height="0.8rem" />
                    </div>
                    <Skeleton width="4rem" height="1.5rem" />
                  </li>
                ))}
              </ul>
            </div>
          </main>
        </div>
      </div>
    </>
  )
}

export default LoadingPage
