using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;

namespace Relay.Controllers.GetDelivery
{
    public class GetDeliveryLogic(RelayDbContext db)
    {
        public virtual async Task<GetDeliveryResponseDTO?> GetDeliveryAsync(Guid userId, Guid deliveryId)
        {
            var result = await db.Deliveries.AsNoTracking()
                .Where(evt => evt.UserId == userId && evt.Id == deliveryId)
                .Join(db.Destinations.Where(destination => destination.UserId == userId),
                    evt => evt.DestinationId, destination => destination.Id,
                    (evt, destination) => new { Delivery = evt, destination.Url, destination.ArchivedAtUtc })
                .FirstOrDefaultAsync();
            
            if (result is null)
            {
                return null;
            }

            var evt = result.Delivery;
            var attempts = await db.DeliveryAttempts
                .Where(attempt => attempt.DeliveryId == evt.Id)
                .OrderByDescending(attempt => attempt.AttemptNumber)
                .ThenBy(attempt => attempt.Id)
                .Select(attempt => new DeliveryAttemptDetails
                {
                    Id = attempt.Id,
                    RequestSignature = attempt.RequestSignature,
                    RequestTimestamp = attempt.RequestTimestamp,
                    Outcome = attempt.Outcome,
                    ResponseBodyPreview = attempt.ResponseBodyPreview,
                    DurationMs = attempt.DurationMs,
                    RetryScheduledFor = attempt.RetryScheduledFor,
                    AttemptNumber = attempt.AttemptNumber,
                })
                .ToArrayAsync();

            return new GetDeliveryResponseDTO
            {
                Id = evt.Id,
                DestinationUrl = result.Url,
                IdempotencyKey = evt.IdempotencyKey,
                CreatedAt = evt.CreatedAt,
                Status = evt.Status,
                CanReplay = evt.Status == DeliveryStatus.Failed && result.ArchivedAtUtc == null,
                FailureReason = evt.FailureReason,
                EventType = evt.EventType,
                Payload = evt.Payload,
                Attempts = attempts,
            };
        }
    }
}
