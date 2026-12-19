using Relay.Data;
using Microsoft.EntityFrameworkCore;
using Relay.Controllers.ListDeliveries;
using Relay.Data.Enums;

namespace Relay.Controllers.GetRecentDeliveries
{
    public class GetRecentDeliveriesLogic(RelayDbContext db)
    {
        public virtual async Task<GetRecentDeliveriesResponseDTO> GetRecentDeliveriesAsync(
            Guid userId,
            DateTime? dateCursor = null,
            Guid? cursorId = null
        )
        {

            try
            {
                var today = DateTime.Today;
                var tomorrow = today.AddDays(1);

                DeliverySummary[] recentDeliveries = await db.Deliveries
                    .Where(evt => evt.UserId == userId
                        && evt.CreatedAt >= today
                        && evt.CreatedAt < tomorrow)
                    .BeforeCursor(dateCursor, cursorId)
                    .Join(
                        db.Destinations.Where(destination => destination.UserId == userId),
                        evt => evt.DestinationId,
                        destination => destination.Id,
                        (evt, destination) => new DeliverySummary
                        {
                            Id = evt.Id,
                            EventType = evt.EventType,
                            Status = evt.Status,
                            DestinationUrl = destination.Url,
                            AttemptCount = evt.TotalAttempts,
                            CreatedAt = evt.CreatedAt,
                            DeliveredAt = evt.DeliveredAt,
                            CanReplay = evt.Status == DeliveryStatus.Failed && destination.ArchivedAtUtc == null,
                        })
                    .OrderByDescending(item => item.CreatedAt)
                    .ThenByDescending(item => item.Id)
                    .Take(16)
                    .ToArrayAsync();

                return new GetRecentDeliveriesResponseDTO { Deliveries = recentDeliveries };
            }

            catch (Exception ex)
            {
                Console.WriteLine($"Error: {ex}");
                throw;
            }

        }
    }
}
