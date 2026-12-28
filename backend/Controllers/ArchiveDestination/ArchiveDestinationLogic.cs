using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Data.Models;

namespace Relay.Controllers.ArchiveDestination
{
    public class ArchiveDestinationLogic(RelayDbContext db)
    {
        public async Task<bool> ArchiveDestination(Guid destinationId, Guid userId, CancellationToken cancellationToken)
        {
            await using var transaction = await db.BeginAccountTransactionAsync(userId, cancellationToken);
            var destination = await db.Destinations.FirstOrDefaultAsync(
                destination => destination.Id == destinationId && destination.UserId == userId, cancellationToken);

            if (destination is null)
            {
                return false;
            }

            if (destination.ArchivedAtUtc is not null)
            {
                return true;
            }

            destination.ArchivedAtUtc = DateTime.UtcNow;
            destination.IsActive = false;
            await db.SaveChangesAsync(cancellationToken);

            await db.Deliveries
                .Where(delivery => delivery.DestinationId == destinationId &&
                    delivery.Status == DeliveryStatus.InProgress && !delivery.AttemptInFlight)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(delivery => delivery.Status, DeliveryStatus.Failed)
                    .SetProperty(delivery => delivery.FailureReason, WebhookDelivery.DestinationArchivedReason)
                    .SetProperty(delivery => delivery.PublishState, delivery => delivery.PublishState == PublishState.Pending
                        ? PublishState.Canceled
                        : delivery.PublishState), cancellationToken);

            await transaction.CommitAsync(cancellationToken);
            return true;
        }
    }
}
