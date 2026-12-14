using Relay.Controllers.ListDeliveries;

namespace Relay.Controllers.GetDeliveriesByStatus
{
    public class GetDeliveriesByStatusResponseDTO
    {
        public required DeliverySummary[] Deliveries { get; init; }
    }
}
