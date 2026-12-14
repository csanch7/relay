namespace Relay.Data.Models
{
    public sealed class Destination
    {
        public required Guid Id { get; set; }
        public required Guid UserId { get; set; }
        public required string Url { get; set; }
        public required string EventType { get; set; }
        public required string EncryptedSigningSecret { get; set; }
        public required bool IsActive { get; set; }
        public DateTime? ArchivedAtUtc { get; set; }

    }
}
