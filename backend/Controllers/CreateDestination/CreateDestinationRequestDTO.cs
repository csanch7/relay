namespace Relay.Controllers.CreateDestination
{
    public class CreateDestinationRequestDTO
    {
        public required string Url { get; set; }
        public required string EventType { get; set; }
    }
}