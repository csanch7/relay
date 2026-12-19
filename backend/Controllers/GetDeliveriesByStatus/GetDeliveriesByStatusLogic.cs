using Microsoft.EntityFrameworkCore;
using Relay.Controllers.ListDeliveries;
using Relay.Data;
using Relay.Data.Enums;

namespace Relay.Controllers.GetDeliveriesByStatus
{
    public class GetDeliveriesByStatusLogic(RelayDbContext db)
    {
        public async Task<GetDeliveriesByStatusResponseDTO> GetDeliveriesAsync(
            Guid userId,
            DeliveryStatus status,
            CancellationToken cancellationToken,
            DateTime? dateCursor = null,
            Guid? cursorId = null)
        {

            var deliveries = await db.Deliveries
                .Where(evt => evt.UserId == userId && evt.Status == status)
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
                .OrderByDescending(evt => evt.CreatedAt)
                .ThenByDescending(evt => evt.Id)
                .Take(6)
                .ToArrayAsync(cancellationToken);



            return new GetDeliveriesByStatusResponseDTO { Deliveries = deliveries };
        }
    }
}
