using Relay.Data;
using Microsoft.EntityFrameworkCore;

namespace Relay.Controllers.ListDeliveries
{
    public class ListDeliveriesLogic(RelayDbContext db)
    {
        public virtual async Task<ListDeliveriesResponseDTO> ListDeliveriesAsync(
            Guid userId,
            DateTime cursor,
            Guid? cursorId = null
        )
        {

            try
            {
                int batchSize = 16;

                DeliveryHistoryItem[] deliveries = await db.Deliveries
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
                        })
                    .OrderByDescending(item => item.CreatedAt)
                    .ThenByDescending(item => item.Id)
                    .Take(batchSize)
                    .ToArrayAsync();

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
