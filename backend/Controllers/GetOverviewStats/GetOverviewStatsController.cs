using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.GetOverviewStats
{
    [Authorize]
    [ApiController]
    public class GetOverviewStatsController(GetOverviewStatsLogic getOverviewStatsLogic) : ControllerBase
    {
        [HttpGet("deliveries/stats")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(GetOverviewStatsResponseDTO))]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<GetOverviewStatsResponseDTO>> LoadOverviewStats(
            CancellationToken cancellationToken)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            var stats = await getOverviewStatsLogic.GetOverviewStats(userId, cancellationToken);
            return stats is null ? Unauthorized() : Ok(stats);
        }
    }
}
