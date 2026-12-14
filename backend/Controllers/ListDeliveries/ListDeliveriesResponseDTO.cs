using Relay.Data.Enums;

namespace Relay.Controllers.ListDeliveries
{
    public class ListDeliveriesResponseDTO
    {
        public DeliveryHistoryItem[]? Deliveries { get; set; }
    }

    public class DeliveryHistoryItem
    {
        public required Guid Id { get; set; }
        public required string EventType { get; set; }
        public required DeliveryStatus Status { get; set; }
        public required string DestinationUrl { get; set; }
        public required int AttemptCount { get; set; }
        public required DateTime CreatedAt { get; set; }
        public required string IdempotencyKey { get; set; }

    }


    public class DeliverySummary
    {
        public required Guid Id { get; set; }
        public required string EventType { get; set; }
        public required DeliveryStatus Status { get; set; }
        public required string DestinationUrl { get; set; }
        public required int AttemptCount { get; set; }
        public required DateTime CreatedAt { get; set; }
        public required DateTime? DeliveredAt { get; set; }
        public required bool CanReplay { get; set; }

    }
}
