using Microsoft.AspNetCore.Mvc;
using Relay.Middleware;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading.RateLimiting;

namespace Relay.Controllers.SubmitEvent
{
    [ApiController]
    [Route("")]
    public class SubmitEventController(
        SubmitEventLogic submitEventLogic,
        PartitionedRateLimiter<Guid> eventRateLimiter) : ControllerBase
    {
        private const int MaxPayloadBytes = 64 * 1024;
        private const int MaxRequestBytes = 256 * 1024;

        [HttpPost("events")]
        [RequestSizeLimit(MaxRequestBytes)]
        [ProducesResponseType(StatusCodes.Status202Accepted)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status413PayloadTooLarge)]
        [ProducesResponseType(StatusCodes.Status422UnprocessableEntity)]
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

            if (Request.Headers["Idempotency-Key"].Count != 1 ||
                string.IsNullOrEmpty(idempotencyKey) || idempotencyKey.Length > 128 ||
                idempotencyKey.Any(character => char.IsWhiteSpace(character) || char.IsControl(character)))
            {
                ModelState.AddModelError("Idempotency-Key", "Provide one idempotency key of 1-128 characters without whitespace or control characters.");
                return ValidationProblem(ModelState);
            }

            var eventTypeError = EventTypeValidator.Validate(request.Type);
            if (eventTypeError is not null)
            {
                ModelState.AddModelError("type", eventTypeError);
                return ValidationProblem(ModelState);
            }

            if (request.Data.ValueKind != JsonValueKind.Object)
            {
                ModelState.AddModelError("data", "Event data must be a JSON object.");
                return ValidationProblem(ModelState);
            }

            if (Encoding.UTF8.GetByteCount(request.Data.GetRawText()) > MaxPayloadBytes ||
                JsonSerializer.SerializeToUtf8Bytes(request.Data).Length > MaxPayloadBytes)
            {
                return Problem(statusCode: StatusCodes.Status413PayloadTooLarge,
                    detail: "Event data must be 64 KiB or smaller.");
            }

            var result = await submitEventLogic.SubmitEventAsync(request, ownerId, idempotencyKey, cancellationToken);
            return result switch
            {
                SubmitEventResult.Accepted => Accepted(),
                SubmitEventResult.DailyRateLimitHit => Problem(
                    statusCode: StatusCodes.Status429TooManyRequests,
                    detail: "You hit your daily limit. Please try again tommorow."
                ),
                SubmitEventResult.MonthlyRateLimitHit => Problem(
                    statusCode: StatusCodes.Status429TooManyRequests,
                    detail: "You hit your monthly limit. Please retry after the month has past."
                ),
                SubmitEventResult.PendingDeliveriesLimit => Problem(
                    statusCode: StatusCodes.Status429TooManyRequests,
                    detail: "You have past the limit of pending deliveries your account can handle. Make sure your deliveries are successful before attempting again"
                ),
                SubmitEventResult.NoMatchingDestinations => Problem(
                    statusCode: StatusCodes.Status422UnprocessableEntity,
                    title: "No matching destinations",
                    detail: $"No active destinations match event type '{request.Type}'."),
                _ => Conflict("This idempotency key was already used with a different event.")
            };
        }
    }
}
