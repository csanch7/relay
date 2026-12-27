using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Data.Models;

namespace Relay.Middleware
{
    internal static class WebhookAttemptClaim
    {
        // Covers the HTTP request and response preview, and lets redelivery recover an abandoned attempt.
        private static readonly TimeSpan Duration = TimeSpan.FromMinutes(2);

        public static IQueryable<WebhookDelivery> PendingRun(RelayDbContext db, WebhookDeliveryMessage message)
            => db.Deliveries.Where(delivery => delivery.Id == message.DeliveryId &&
                delivery.DeliveryRun == message.DeliveryRun && delivery.Status == DeliveryStatus.InProgress);

        public static async Task<bool> TryAcquireAsync(
            IQueryable<WebhookDelivery> pendingRun, CancellationToken cancellationToken)
        {
            var now = DateTime.UtcNow;
            var claimId = Guid.NewGuid();
            var expiresAt = now + Duration;
            var updated = await pendingRun
                .Where(delivery => delivery.AttemptClaimExpiresAtUtc == null || delivery.AttemptClaimExpiresAtUtc <= now)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(delivery => delivery.AttemptInFlight, true)
                    .SetProperty(delivery => delivery.AttemptClaimId, (Guid?)claimId)
                    .SetProperty(delivery => delivery.AttemptClaimExpiresAtUtc, (DateTime?)expiresAt), cancellationToken);
            return updated == 1;
        }

        public static void Clear(WebhookDelivery delivery)
        {
            delivery.AttemptInFlight = false;
            delivery.AttemptClaimId = null;
            delivery.AttemptClaimExpiresAtUtc = null;
        }
    }
}
