using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Data.Models;
using Relay.Middleware;

namespace Relay.Controllers.SubmitEvent
{
    public enum SubmitEventResult
    {
        Accepted,
        Unauthorized,
        IdempotencyConflict
    }

    public class SubmitEventLogic(RelayDbContext db, SecretGenerator secretGenerator, WebhookPublishSignal publishSignal)
    {
        public async Task<SubmitEventResult> SubmitEventAsync(
            SubmitEventRequestDTO request,
            string apiKey,
            string idempotencyKey,
            CancellationToken cancellationToken)
        {
            var apiKeyHash = secretGenerator.HashApiKey(apiKey);
            var userId = await db.Users
                .Where(user => user.ApiKeyHash == apiKeyHash)
                .Select(user => (Guid?)user.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (userId is not Guid ownerId)
            {
                return SubmitEventResult.Unauthorized;
            }

            // SQLite serializes the key check and inserts so concurrent requests cannot both create deliveries.
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            var existing = await db.Deliveries.AsNoTracking()
                .Where(delivery => delivery.UserId == ownerId && delivery.IdempotencyKey == idempotencyKey)
                .Select(delivery => new { delivery.EventType, delivery.Payload })
                .FirstOrDefaultAsync(cancellationToken);

            if (existing is not null)
            {
                return existing.EventType == request.Type && JsonElement.DeepEquals(existing.Payload, request.Data)
                    ? SubmitEventResult.Accepted
                    : SubmitEventResult.IdempotencyConflict;
            }

            var destinationIds = await db.Destinations
                .Where(destination => destination.UserId == ownerId &&
                    destination.EventType == request.Type && destination.IsActive && destination.ArchivedAtUtc == null)
                .Select(destination => destination.Id)
                .ToArrayAsync(cancellationToken);

            var createdAt = DateTime.Now;
            db.Deliveries.AddRange(destinationIds.Select(destinationId => new WebhookDelivery
            {
                Id = Guid.NewGuid(),
                UserId = ownerId,
                IdempotencyKey = idempotencyKey,
                EventType = request.Type,
                Payload = request.Data,
                CreatedAt = createdAt,
                DestinationId = destinationId,
                Status = DeliveryStatus.InProgress,
                PublishState = PublishState.Pending,
                TotalAttempts = 0,
                AttemptsInCurrentRun = 0
            }));

            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            if (destinationIds.Length > 0)
            {
                publishSignal.RequestDrain();
            }

            return SubmitEventResult.Accepted;
        }
    }
}
