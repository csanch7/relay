using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;

namespace Relay.Middleware
{
    public class SecretGenerator()
    {
        public string GenerateSigningSecret()
        {
            string signingSecret = $"whsec_{Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()}";
            return signingSecret;
        }

        public string GenerateApiKey()
        {
            string apiKey = "relay_" + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
            return apiKey;
        }

        public string HashApiKey(string apiKey)
        {
            byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(apiKey));
            return Convert.ToHexString(hash);
        }
    }
}