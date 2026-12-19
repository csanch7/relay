using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.GetRecentDeliveries
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class GetRecentDeliveriesController(GetRecentDeliveriesLogic getRecentDeliveriesLogic) : ControllerBase
    {
        [HttpGet("deliveries/recent")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(GetRecentDeliveriesResponseDTO))]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<GetRecentDeliveriesResponseDTO>> GetRecentDeliveries(
            [FromQuery] DateTime? dateCursor,
            [FromQuery] Guid? cursorId)
        {
            try
            {

                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                if (cursorId.HasValue && !dateCursor.HasValue) return BadRequest();

                return Ok(await getRecentDeliveriesLogic.GetRecentDeliveriesAsync(userId, dateCursor, cursorId));
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
