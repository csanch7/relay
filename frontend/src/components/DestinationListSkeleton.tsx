import { Skeleton } from './Skeleton'

export default function DestinationListSkeleton({
  signed = false,
}: {
  signed?: boolean
}) {
  return (
    <div aria-hidden="true">
      {!signed && (
        <div className="destination-list-columns">
          <span>Endpoint</span>
          <span>Status</span>
        </div>
      )}
      <ul
        className={`${signed ? 'signed-destination-list' : 'destination-list'} skeleton-list`}
      >
        {[1, 2, 3, 4].map((row) => (
          <li key={row}>
            <div className="destination-list-info">
              <Skeleton width="min(85%, 22rem)" />
              <Skeleton width="8rem" height="0.8125rem" />
            </div>
            {signed ? (
              <Skeleton
                className="signed-destination-reveal"
                width="13rem"
                height="2.375rem"
              />
            ) : (
              <>
                <Skeleton
                  className="skeleton-destination-status"
                  width="5rem"
                  height="1.25rem"
                />
                <Skeleton
                  className="skeleton-destination-action"
                  width="5rem"
                  height="2.375rem"
                />
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
