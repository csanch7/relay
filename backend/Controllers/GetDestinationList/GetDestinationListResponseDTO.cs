namespace Relay.Controllers.GetDestinationList
{
    public class GetDestinationListResponseDTO
    {
        public required Guid Id { get; set; }
        public required string Url { get; set; }
        public required string EventType { get; set; }
        public required string SigningSecret { get; set; }
        public required bool IsActive { get; set; }

    }
}