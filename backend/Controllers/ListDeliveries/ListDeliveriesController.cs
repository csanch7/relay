using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.ListDeliveries
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class ListDeliveriesController(ListDeliveriesLogic listDeliveriesLogic) : ControllerBase
    {
        [HttpGet("deliveries")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(ListDeliveriesResponseDTO))]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<ListDeliveriesResponseDTO>> ListDeliveries(
            [FromQuery] string dateCursor,
            [FromQuery] Guid? cursorId
        )
        {
            try
            {

                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                if (!DateTime.TryParse(dateCursor, out DateTime cursor))
                {
                    return BadRequest();
                }

                return Ok(await listDeliveriesLogic.ListDeliveriesAsync(userId, cursor, cursorId));
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
