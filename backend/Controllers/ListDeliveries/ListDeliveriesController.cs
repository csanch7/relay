using System.Security.Claims;
using System.ComponentModel.DataAnnotations;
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
            [FromQuery] DateTime? dateCursor,
            [FromQuery] Guid? cursorId,
            [FromQuery] string? searchText,
            [FromQuery] string? status,
            CancellationToken cancellationToken,
            [FromQuery, Range(1, 100)] int pageSize = 16
        )
        {
            try
            {

                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                if (cursorId.HasValue && !dateCursor.HasValue) return BadRequest();

                return Ok(await listDeliveriesLogic.ListDeliveriesAsync(userId, status, dateCursor, cursorId, searchText, pageSize, cancellationToken));
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
