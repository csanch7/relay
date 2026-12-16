using Microsoft.Extensions.Caching.Memory;

namespace Relay.Middleware
{
    public sealed class LoginFailureThrottle : IDisposable
    {
        private const int FailureThreshold = 5;
        private const int MaximumCount = 9;
        private static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(15);
        private readonly MemoryCache _failures = new(new MemoryCacheOptions { SizeLimit = 10_000 });
        private readonly object _gate = new();

        public TimeSpan? GetRetryAfter(string key)
        {
            var state = _failures.Get<FailureState>(key);
            var now = DateTimeOffset.UtcNow;
            return state is not null && state.RetryAt > now ? state.RetryAt - now : null;
        }

        public void RecordFailure(string key)
        {
            lock (_gate)
            {
                var now = DateTimeOffset.UtcNow;
                var state = _failures.Get<FailureState>(key);
                if (state is not null && state.RetryAt > now)
                {
                    return;
                }

                if (state?.WindowEnd <= now)
                {
                    state = null;
                }

                var count = Math.Min((state?.Count ?? 0) + 1, MaximumCount);
                var windowEnd = state?.WindowEnd ?? now + FailureWindow;
                var cooldownSeconds = count >= FailureThreshold
                    ? Math.Min(300, 30 * (1 << (count - FailureThreshold)))
                    : 0;
                var retryAt = now.AddSeconds(cooldownSeconds);

                _failures.Set(key, new FailureState(count, windowEnd, retryAt), new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpiration = retryAt > windowEnd ? retryAt : windowEnd
                });
            }
        }

        public void Reset(string key)
        {
            lock (_gate)
            {
                _failures.Remove(key);
            }
        }

        public void Dispose() => _failures.Dispose();

        private sealed record FailureState(int Count, DateTimeOffset WindowEnd, DateTimeOffset RetryAt);
    }
}
