using Relay.Data;
using Microsoft.EntityFrameworkCore;

namespace Relay.Controllers.ListDeliveries
{
    public class ListDeliveriesLogic(RelayDbContext db)
    {
        public virtual async Task<ListDeliveriesResponseDTO> ListDeliveriesAsync(
            Guid userId
        )
        {

            try
            {

                DeliveryHistoryItem[] deliveries = await db.Deliveries
                    .Where(evt => evt.UserId == userId)
                    .Join(
                        db.Destinations.Where(destination => destination.UserId == userId),
                        evt => evt.DestinationId,
                        destination => destination.Id,
                        (evt, destination) => new DeliveryHistoryItem
                        {
                            Id = evt.Id,
                            EventType = evt.EventType,
                            Status = evt.Status,
                            DestinationUrl = destination.Url,
                            AttemptCount = evt.TotalAttempts,
                            CreatedAt = evt.CreatedAt,
                            IdempotencyKey = evt.IdempotencyKey,
                        })
                    .OrderByDescending(item => item.CreatedAt)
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
