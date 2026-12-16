using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Threading.RateLimiting;

namespace Relay.Middleware
{
    public static class RelayRateLimits
    {
        public const string Register = "register";
        public const string Login = "login";
        public const string Replay = "replay";
        public const string RotateApiKey = "rotate-api-key";

        public static void AddRelayRateLimits(this IServiceCollection services, bool onRender)
        {
            services.AddSingleton<LoginFailureThrottle>();
            services.AddSingleton(_ => PartitionedRateLimiter.Create<Guid, Guid>(accountId =>
                RateLimitPartition.GetTokenBucketLimiter(accountId, _ => new TokenBucketRateLimiterOptions
                {
                    TokenLimit = 15,
                    TokensPerPeriod = 1,
                    ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                    AutoReplenishment = true,
                    QueueLimit = 0
                })));

            services.AddRateLimiter(options =>
            {
                options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
                options.OnRejected = (context, _) =>
                {
                    SetRetryAfter(context.HttpContext.Response, context.Lease);
                    return ValueTask.CompletedTask;
                };

                options.AddPolicy(Register, context => FixedWindow(ClientIp(context, onRender), 5, TimeSpan.FromHours(1)));
                options.AddPolicy(Login, context => FixedWindow(ClientIp(context, onRender), 30, TimeSpan.FromMinutes(5)));
                options.AddPolicy(Replay, context => FixedWindow(AccountId(context), 10, TimeSpan.FromMinutes(1)));
                options.AddPolicy(RotateApiKey, context => FixedWindow(AccountId(context), 3, TimeSpan.FromHours(1)));
            });
        }

        public static void SetRetryAfter(HttpResponse response, RateLimitLease lease)
        {
            SetRetryAfter(response, lease.TryGetMetadata(MetadataName.RetryAfter, out var delay)
                ? delay
                : TimeSpan.FromSeconds(1));
        }

        public static void SetRetryAfter(HttpResponse response, TimeSpan delay)
        {
            response.Headers.RetryAfter = Math.Max(1, Math.Ceiling(delay.TotalSeconds))
                .ToString(CultureInfo.InvariantCulture);
        }

        private static RateLimitPartition<string> FixedWindow(string key, int limit, TimeSpan window)
            => RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = limit,
                Window = window,
                QueueLimit = 0,
                AutoReplenishment = true
            });

        private static string AccountId(HttpContext context)
            => context.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "unknown";

        private static string ClientIp(HttpContext context, bool onRender)
        {
            var address = context.Connection.RemoteIpAddress;
            if (onRender && context.Request.Headers.TryGetValue("X-Forwarded-For", out var forwarded) &&
                forwarded.Count > 0 && forwarded[^1] is { } chain)
            {
                // Render appends the visitor address. Earlier entries can be supplied by the caller.
                var lastHop = chain.AsSpan(chain.LastIndexOf(',') + 1).Trim();
                if (IPAddress.TryParse(lastHop, out var visitor))
                {
                    address = visitor;
                }
            }

            return address is { IsIPv4MappedToIPv6: true }
                ? address.MapToIPv4().ToString()
                : address?.ToString() ?? "unknown";
        }
    }
}
