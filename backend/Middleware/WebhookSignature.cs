using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Relay.Middleware
{
    internal static class WebhookSignature
    {
        public static (string Timestamp, string Signature) Create(
            DateTimeOffset sentAt, byte[] payload, string signingSecret)
        {
            var timestamp = sentAt.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
            var prefix = Encoding.UTF8.GetBytes(timestamp + ".");
            var signedBytes = new byte[prefix.Length + payload.Length];
            prefix.CopyTo(signedBytes, 0);
            payload.CopyTo(signedBytes, prefix.Length);

            var mac = HMACSHA256.HashData(Encoding.UTF8.GetBytes(signingSecret), signedBytes);
            return (timestamp, $"sha256={Convert.ToHexString(mac).ToLowerInvariant()}");
        }
    }
}
