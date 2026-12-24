using System.Data;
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
        NotReplayable,
        DailyLimitHit,
        MonthlyLimitHit,
        PendingLimitHit
    }

    public class ReplayDeliveryLogic(RelayDbContext db, WebhookPublishSignal publishSignal)
    {
        public async Task<ReplayResult> ReplayDeliveryAsync(
            Guid userId, Guid deliveryId, CancellationToken cancellationToken)
        {
            var strategy = db.CreateSerializableExecutionStrategy();
            var result = await strategy.ExecuteAsync(
                token => ReplayDeliveryOnceAsync(userId, deliveryId, token), cancellationToken);

            if (result == ReplayResult.Accepted)
            {
                publishSignal.RequestDrain();
            }

            return result;
        }

        private async Task<ReplayResult> ReplayDeliveryOnceAsync(
            Guid userId, Guid deliveryId, CancellationToken cancellationToken)
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);

            var ownedDelivery = db.Deliveries.Where(delivery => delivery.UserId == userId && delivery.Id == deliveryId);
            var replayableDelivery = ownedDelivery.Where(delivery => delivery.Status == DeliveryStatus.Failed &&
                db.Destinations.Any(destination => destination.Id == delivery.DestinationId && destination.ArchivedAtUtc == null));

            if (!await replayableDelivery.AnyAsync(cancellationToken))
            {
                return await ownedDelivery.AnyAsync(cancellationToken) ? ReplayResult.NotReplayable : ReplayResult.NotFound;
            }

            var quota = await DeliveryQuota.ReserveAsync(db, userId, 1, cancellationToken);
            if (quota != DeliveryQuotaResult.Accepted)
            {
                return quota switch
                {
                    DeliveryQuotaResult.DailyLimitHit => ReplayResult.DailyLimitHit,
                    DeliveryQuotaResult.MonthlyLimitHit => ReplayResult.MonthlyLimitHit,
                    DeliveryQuotaResult.PendingLimitHit => ReplayResult.PendingLimitHit,
                    _ => ReplayResult.NotFound
                };
            }

            var updated = await replayableDelivery
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(delivery => delivery.AttemptsInCurrentRun, 0)
                    .SetProperty(delivery => delivery.DeliveredAt, (DateTime?)null)
                    .SetProperty(delivery => delivery.FailureReason, (string?)null)
                    .SetProperty(delivery => delivery.Status, DeliveryStatus.InProgress)
                    .SetProperty(delivery => delivery.PublishState, PublishState.Pending)
                    .SetProperty(delivery => delivery.DeliveryRun, delivery => delivery.DeliveryRun + 1),
                    cancellationToken);

            if (updated == 0)
            {
                return ReplayResult.NotReplayable;
            }

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return ReplayResult.Accepted;
        }
    }
}
