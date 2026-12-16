using Microsoft.AspNetCore.Mvc;
using Relay.Middleware;
using System.Net.Http.Headers;
using System.Threading.RateLimiting;

namespace Relay.Controllers.SubmitEvent
{
    [ApiController]
    [Route("")]
    public class SubmitEventController(
        SubmitEventLogic submitEventLogic,
        PartitionedRateLimiter<Guid> eventRateLimiter) : ControllerBase
    {
        [HttpPost("events")]
        [ProducesResponseType(StatusCodes.Status202Accepted)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        public async Task<ActionResult> SubmitEvent(
            [FromHeader(Name = "Idempotency-Key")] string idempotencyKey,
            [FromHeader(Name = "Authorization")] string? authorization,
            [FromBody] SubmitEventRequestDTO request,
            CancellationToken cancellationToken)
        {
            if (!AuthenticationHeaderValue.TryParse(authorization, out var credentials) ||
                !string.Equals(credentials.Scheme, "Bearer", StringComparison.OrdinalIgnoreCase) ||
                string.IsNullOrWhiteSpace(credentials.Parameter))
            {
                return Unauthorized();
            }

            if (await submitEventLogic.FindOwnerAsync(credentials.Parameter, cancellationToken) is not Guid ownerId)
            {
                return Unauthorized();
            }

            using var permit = eventRateLimiter.AttemptAcquire(ownerId);
            if (!permit.IsAcquired)
            {
                RelayRateLimits.SetRetryAfter(Response, permit);
                return StatusCode(StatusCodes.Status429TooManyRequests);
            }

            var result = await submitEventLogic.SubmitEventAsync(request, ownerId, idempotencyKey, cancellationToken);
            return result switch
            {
                SubmitEventResult.Accepted => Accepted(),
                _ => Conflict("This idempotency key was already used with a different event.")
            };
        }
    }
}
