using System.Text.Json;
using Relay.Data.Enums;

namespace Relay.Controllers.GetDelivery
{
    public class GetDeliveryResponseDTO
    {
        public required Guid Id { get; set; }
        public required string DestinationUrl { get; set; }
        public required string IdempotencyKey { get; set; }
        public required DateTime CreatedAt { get; set; }
        public required DeliveryStatus Status { get; set; }
        public required bool CanReplay { get; set; }
        public string? FailureReason { get; set; }
        public required string EventType { get; set; }
        public required JsonElement Payload { get; set; }
        public required DeliveryAttemptDetails[] Attempts { get; set; }
    }

    public class DeliveryAttemptDetails
    {
        public required Guid Id { get; set; }
        public required string RequestTimestamp { get; set; }
        public required string RequestSignature { get; set; }
        public string? Outcome { get; set; }
        public string? ResponseBodyPreview { get; set; }
        public double? DurationMs { get; set; }
        public DateTime? RetryScheduledFor { get; set; }
        public required int AttemptNumber { get; set; }
    }
}
