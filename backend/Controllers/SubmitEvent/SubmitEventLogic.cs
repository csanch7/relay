using System.Data;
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
        IdempotencyConflict,
        NoMatchingDestinations,
        DailyRateLimitHit,
        MonthlyRateLimitHit,
        PendingDeliveriesLimit

    }

    public class SubmitEventLogic(RelayDbContext db, SecretGenerator secretGenerator, WebhookPublishSignal publishSignal)
    {
        public Task<Guid?> FindOwnerAsync(
            string apiKey,
            CancellationToken cancellationToken)
        {
            var apiKeyHash = secretGenerator.HashApiKey(apiKey);
            return db.Users
                .Where(user => user.ApiKeyHash == apiKeyHash)
                .Select(user => (Guid?)user.Id)
                .FirstOrDefaultAsync(cancellationToken);
        }

        public async Task<SubmitEventResult> SubmitEventAsync(
            SubmitEventRequestDTO request,
            Guid ownerId,
            string idempotencyKey,
            CancellationToken cancellationToken)
        {
            var strategy = db.CreateEventSubmissionExecutionStrategy();
            var result = await strategy.ExecuteAsync(
                token => SubmitEventOnceAsync(request, ownerId, idempotencyKey, token),
                cancellationToken);

            if (result == SubmitEventResult.Accepted)
            {
                // A previous request may have committed before signaling the publisher.
                publishSignal.RequestDrain();
            }

            return result;
        }

        private async Task<SubmitEventResult> SubmitEventOnceAsync(
            SubmitEventRequestDTO request,
            Guid ownerId,
            string idempotencyKey,
            CancellationToken cancellationToken)
        {
            // Each retry starts with a fresh transaction and discards failed tracked inserts.
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);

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


            var user = await db.Users.Where(u => u.Id == ownerId).FirstOrDefaultAsync(cancellationToken: cancellationToken);

            if (user is null || destinationIds.Length == 0)
            {
                return SubmitEventResult.NoMatchingDestinations;
            }

            var today = DateTime.UtcNow.Date;
            var monthStart = new DateTime(today.Year, today.Month, 1, 0, 0, 0, DateTimeKind.Utc);

            if (user.DailyResetTime.Date < today)
            {
                user.DailyWebhookDeliveries = 0;
                user.DailyResetTime = today;
            }

            if (user.MonthlyResetTime.Date < monthStart)
            {
                user.MonthlyWebhookDeliveries = 0;
                user.MonthlyResetTime = monthStart;
            }

            if (destinationIds.Length + user.DailyWebhookDeliveries > (int)BasicTierLimits.WebhookDeliveriesPerDay)
            {
                return SubmitEventResult.DailyRateLimitHit;
            }

            if (destinationIds.Length + user.MonthlyWebhookDeliveries > (int)BasicTierLimits.WebhookDeliveriesPerMonth)
            {
                return SubmitEventResult.MonthlyRateLimitHit;
            }

            var pendingCount = await db.Deliveries.CountAsync(del => del.Status == DeliveryStatus.InProgress && del.UserId == ownerId, cancellationToken: cancellationToken);

            if (destinationIds.Length + pendingCount > (int)BasicTierLimits.PendingDeliveries)
            {
                return SubmitEventResult.PendingDeliveriesLimit;
            }

            user.DailyWebhookDeliveries += destinationIds.Length;
            user.MonthlyWebhookDeliveries += destinationIds.Length;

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

            return SubmitEventResult.Accepted;
        }
    }
}
