namespace Relay.Data.Models
{
    public sealed class DeliveryAttempt
    {
        public required Guid Id { get; set; }
        public required Guid DeliveryId { get; set; }
        public required int AttemptNumber { get; set; }
        public required string RequestTimestamp { get; set; }
        public required string RequestSignature { get; set; }
        public string? Outcome { get; set; }
        public string? ResponseBodyPreview { get; set; }
        public DateTime? RetryScheduledFor { get; set; }
        public double? DurationMs { get; set; }

    }
}
