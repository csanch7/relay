using System.Text.Json;
using System.Text.Json.Serialization;

namespace Relay.Middleware
{
    public sealed class WebhookDeliveryMessage
    {
        [JsonPropertyName("Id")]
        public required Guid DeliveryId { get; set; }
        public int DeliveryRun { get; set; }
        [JsonPropertyName("Type")]
        public required string EventType { get; set; }
        [JsonPropertyName("Data")]
        public required JsonElement Payload { get; set; }
        public required string EncryptedSigningSecret { get; set; }
    }
}
