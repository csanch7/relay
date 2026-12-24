using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Relay.Data;
using Relay.Middleware;

namespace Relay.Controllers.ReplayDelivery
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class ReplayDeliveryController(ReplayDeliveryLogic replayDeliveryLogic) : ControllerBase
    {
        [HttpPost("deliveries/{id:guid}/replay")]
        [EnableRateLimiting(RelayRateLimits.Replay)]
        [ProducesResponseType(StatusCodes.Status202Accepted)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        public async Task<ActionResult> ReplayDeliveryHandler(
            Guid id, CancellationToken cancellationToken)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            var result = await replayDeliveryLogic.ReplayDeliveryAsync(userId, id, cancellationToken);
            return result switch
            {
                ReplayResult.Accepted => Accepted(),
                ReplayResult.NotFound => NotFound(),
                ReplayResult.DailyLimitHit => Problem(statusCode: StatusCodes.Status429TooManyRequests,
                    detail: DeliveryQuota.DailyLimitMessage),
                ReplayResult.MonthlyLimitHit => Problem(statusCode: StatusCodes.Status429TooManyRequests,
                    detail: DeliveryQuota.MonthlyLimitMessage),
                ReplayResult.PendingLimitHit => Problem(statusCode: StatusCodes.Status429TooManyRequests,
                    detail: DeliveryQuota.PendingLimitMessage),
                _ => Conflict()
            };
        }
    }
}
