using System.Text.Json;
using Relay.Data.Enums;

namespace Relay.Data.Models
{
    public sealed class WebhookDelivery
    {
        public const string DestinationArchivedReason = "Destination archived";

        public required Guid Id { get; set; }
        public required Guid UserId { get; set; }
        public required string IdempotencyKey { get; set; }
        public required string EventType { get; set; }
        public required JsonElement Payload { get; set; }
        public required DateTime CreatedAt { get; set; }
        public required Guid DestinationId { get; set; }
        public required DeliveryStatus Status { get; set; }
        public PublishState PublishState { get; set; }
        public int DeliveryRun { get; set; }
        public bool AttemptInFlight { get; set; }
        public Guid? AttemptClaimId { get; set; }
        public DateTime? AttemptClaimExpiresAtUtc { get; set; }
        public string? FailureReason { get; set; }
        public required int TotalAttempts { get; set; }
        public required int AttemptsInCurrentRun { get; set; }
        public DateTime? DeliveredAt { get; set; }

    }
}
