using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;

namespace Relay.Controllers.GetOverviewStats
{
    public class GetOverviewStatsLogic(RelayDbContext db)
    {
        public virtual async Task<GetOverviewStatsResponseDTO?> GetOverviewStats(
            Guid userId,
            CancellationToken cancellationToken = default)
        {
            var user = await db.Users.AsNoTracking()
                .SingleOrDefaultAsync(user => user.Id == userId, cancellationToken);
            if (user is null)
            {
                return null;
            }

            DeliveryQuota.ResetExpiredPeriods(user, DateTime.UtcNow.Date);
            var dailyLimit = (int)BasicTierLimits.WebhookDeliveriesPerDay;
            var monthlyLimit = (int)BasicTierLimits.WebhookDeliveriesPerMonth;

            var today = DateTime.Today;
            var tomorrow = today.AddDays(1);
            var todayEvents = db.Deliveries.Where(evt =>
                evt.UserId == userId && evt.CreatedAt >= today && evt.CreatedAt < tomorrow);

            var counts = await todayEvents
                .Where(evt => evt.Status == DeliveryStatus.Delivered || evt.Status == DeliveryStatus.Failed)
                .GroupBy(_ => 1)
                .Select(events => new
                {
                    Completed = events.Count(),
                    Delivered = events.Count(evt => evt.Status == DeliveryStatus.Delivered)
                })
                .SingleOrDefaultAsync(cancellationToken);

            var sortedLatencies = await db.DeliveryAttempts
                .Where(attempt => attempt.DurationMs.HasValue)
                .Join(
                    todayEvents,
                    attempt => attempt.DeliveryId,
                    evt => evt.Id,
                    (attempt, _) => attempt.DurationMs!.Value)
                .OrderBy(latency => latency)
                .ToArrayAsync(cancellationToken);

            var sampleCount = sortedLatencies.Length;
            return new GetOverviewStatsResponseDTO
            {
                SuccessRatePercentage = counts is null
                    ? null
                    : ((double)counts.Delivered / counts.Completed).ToString("P1"),
                AverageLatencyMs = sampleCount == 0 ? null : sortedLatencies.Average(),
                P95LatencyMs = sampleCount == 0
                    ? null
                    : sortedLatencies[(int)Math.Ceiling(0.95 * sampleCount) - 1],
                LatencySampleCount = sampleCount,
                DailyDeliveryLimit = dailyLimit,
                DailyDeliveriesRemaining = Math.Clamp(dailyLimit - user.DailyWebhookDeliveries, 0, dailyLimit),
                MonthlyDeliveryLimit = monthlyLimit,
                MonthlyDeliveriesRemaining = Math.Clamp(monthlyLimit - user.MonthlyWebhookDeliveries, 0, monthlyLimit)
            };
        }
    }
}
