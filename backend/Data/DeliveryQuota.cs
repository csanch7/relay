using Microsoft.EntityFrameworkCore;
using Relay.Data.Enums;
using Relay.Data.Models;

namespace Relay.Data
{
    public enum DeliveryQuotaResult
    {
        Accepted,
        AccountNotFound,
        DailyLimitHit,
        MonthlyLimitHit,
        PendingLimitHit
    }

    public static class DeliveryQuota
    {
        // The caller holds the account transaction and saves the reservation and its deliveries together.
        public static async Task<DeliveryQuotaResult> ReserveAsync(
            RelayDbContext db, Guid userId, int deliveryCount, CancellationToken cancellationToken)
        {
            var user = await db.Users.FirstOrDefaultAsync(user => user.Id == userId, cancellationToken);
            if (user is null)
            {
                return DeliveryQuotaResult.AccountNotFound;
            }

            ResetExpiredPeriods(user, DateTime.UtcNow.Date);

            if (user.DailyWebhookDeliveries + deliveryCount > (int)BasicTierLimits.WebhookDeliveriesPerDay)
            {
                return DeliveryQuotaResult.DailyLimitHit;
            }

            if (user.MonthlyWebhookDeliveries + deliveryCount > (int)BasicTierLimits.WebhookDeliveriesPerMonth)
            {
                return DeliveryQuotaResult.MonthlyLimitHit;
            }

            var pendingCount = await db.Deliveries.CountAsync(delivery =>
                delivery.UserId == userId && delivery.Status == DeliveryStatus.InProgress, cancellationToken);
            if (pendingCount + deliveryCount > (int)BasicTierLimits.PendingDeliveries)
            {
                return DeliveryQuotaResult.PendingLimitHit;
            }

            user.DailyWebhookDeliveries += deliveryCount;
            user.MonthlyWebhookDeliveries += deliveryCount;
            return DeliveryQuotaResult.Accepted;
        }

        public static void ResetExpiredPeriods(User user, DateTime today)
        {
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
        }

        public const string DailyLimitMessage = "You have reached your daily delivery limit. Try again tomorrow (UTC).";
        public const string MonthlyLimitMessage = "You have reached your monthly delivery limit. Try again next month (UTC).";
        public const string PendingLimitMessage = "You have reached your pending delivery limit. Wait for deliveries to finish before trying again.";
    }
}
