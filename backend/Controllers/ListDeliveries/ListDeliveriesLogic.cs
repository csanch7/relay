using Relay.Data;
using Microsoft.EntityFrameworkCore;
using Relay.Data.Enums;

namespace Relay.Controllers.ListDeliveries
{
    public class ListDeliveriesLogic(RelayDbContext db)
    {
        public virtual async Task<ListDeliveriesResponseDTO> ListDeliveriesAsync(
            Guid userId,
            string? status,
            DateTime? cursor,
            Guid? cursorId = null,
            string? searchText = null,
            int pageSize = 16,
            CancellationToken cancellationToken = default
        )
        {

            try
            {
                var query = db.Deliveries
                    .Where(del => del.UserId == userId)
                    .BeforeCursor(cursor, cursorId)
                    .Join(
                        db.Destinations.Where(destination => destination.UserId == userId),
                        delivery => delivery.DestinationId,
                        destination => destination.Id,
                        (delivery, destination) => new DeliveryHistoryItem
                        {
                            Id = delivery.Id,
                            EventType = delivery.EventType,
                            Status = delivery.Status,
                            DestinationUrl = destination.Url,
                            AttemptCount = delivery.TotalAttempts,
                            CreatedAt = delivery.CreatedAt,
                            IdempotencyKey = delivery.IdempotencyKey,
                            DeliveredAt = delivery.DeliveredAt,
                            CanReplay = delivery.Status == DeliveryStatus.Failed && destination.ArchivedAtUtc == null,
                        });

                if (!string.IsNullOrWhiteSpace(searchText))
                {
                    var searchPattern = $"%{searchText.Trim().ToLowerInvariant()}%";
                    query = query.Where(delivery =>
                        EF.Functions.Like(delivery.DestinationUrl.ToLower(), searchPattern) ||
                        EF.Functions.Like(delivery.EventType.ToLower(), searchPattern) ||
                        EF.Functions.Like(delivery.IdempotencyKey.ToLower(), searchPattern));
                }

                if (Enum.TryParse(status, true, out DeliveryStatus result) && Enum.IsDefined(result))
                {
                    query = query.Where(delivery => delivery.Status == result);
                }

                DeliveryHistoryItem[] deliveries = await query
                    .OrderByDescending(item => item.CreatedAt)
                    .ThenByDescending(item => item.Id)
                    .Take(pageSize)
                    .ToArrayAsync(cancellationToken);

                return new ListDeliveriesResponseDTO { Deliveries = deliveries };
            }

            catch (Exception ex)
            {
                Console.WriteLine($"Error: {ex}");
                throw;
            }

        }
    }
}
