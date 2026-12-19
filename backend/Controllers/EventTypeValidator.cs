using System.Text.RegularExpressions;

namespace Relay.Controllers
{
    internal static class EventTypeValidator
    {
        public static string? Validate(string? eventType)
        {
            if (string.IsNullOrEmpty(eventType) || eventType.Length > 128 ||
                !Regex.IsMatch(eventType, @"\A[a-z0-9_-]+(?:\.[a-z0-9_-]+)+\z"))
            {
                return "Use at least two dot-separated segments, with lowercase letters, numbers, underscores or hyphens, up to 128 characters.";
            }

            return null;
        }
    }
}
