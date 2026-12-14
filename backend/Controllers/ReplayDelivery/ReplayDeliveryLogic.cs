using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Middleware;

namespace Relay.Controllers.ReplayDelivery
{
    public enum ReplayResult
    {
        Accepted,
        NotFound,
        NotReplayable
    }

    public class ReplayDeliveryLogic(RelayDbContext db, WebhookPublishSignal publishSignal)
    {
        public async Task<ReplayResult> ReplayDeliveryAsync(
            Guid userId, Guid deliveryId, CancellationToken cancellationToken)
        {
            var ownedDelivery = db.Deliveries.Where(delivery => delivery.UserId == userId && delivery.Id == deliveryId);
            var updated = await ownedDelivery
                .Where(delivery => delivery.Status == DeliveryStatus.Failed &&
                    db.Destinations.Any(destination => destination.Id == delivery.DestinationId && destination.ArchivedAtUtc == null))
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(delivery => delivery.AttemptsInCurrentRun, 0)
                    .SetProperty(delivery => delivery.DeliveredAt, (DateTime?)null)
                    .SetProperty(delivery => delivery.FailureReason, (string?)null)
                    .SetProperty(delivery => delivery.Status, DeliveryStatus.InProgress)
                    .SetProperty(delivery => delivery.PublishState, PublishState.Pending)
                    .SetProperty(delivery => delivery.DeliveryRun, delivery => delivery.DeliveryRun + 1),
                    cancellationToken);

            if (updated > 0)
            {
                publishSignal.RequestDrain();
                return ReplayResult.Accepted;
            }

            return await ownedDelivery.AnyAsync(cancellationToken) ? ReplayResult.NotReplayable : ReplayResult.NotFound;
        }
    }
}
