using System.Text.Json;

namespace Relay.Controllers.SubmitEvent
{
    public class SubmitEventRequestDTO
    {
        public required string Type { get; set; }
        public required JsonElement Data { get; set; }
    }
}