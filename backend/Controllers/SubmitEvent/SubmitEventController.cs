using Microsoft.AspNetCore.Mvc;
using System.Net.Http.Headers;

namespace Relay.Controllers.SubmitEvent
{
    [ApiController]
    [Route("")]
    public class SubmitEventController(SubmitEventLogic submitEventLogic) : ControllerBase
    {
        [HttpPost("events")]
        [ProducesResponseType(StatusCodes.Status202Accepted)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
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

            var result = await submitEventLogic.SubmitEventAsync(
                request, credentials.Parameter, idempotencyKey, cancellationToken);
            return result switch
            {
                SubmitEventResult.Accepted => Accepted(),
                SubmitEventResult.Unauthorized => Unauthorized(),
                _ => Conflict("This idempotency key was already used with a different event.")
            };
        }
    }
}
