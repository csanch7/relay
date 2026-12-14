using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.GetDestination
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class GetDestinationController(GetDestinationLogic getDestinationLogic) : ControllerBase
    {
        [HttpGet("destinations/{id}")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(GetDestinationResponseDTO))]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<GetDestinationResponseDTO>> GetDestination(
            [FromRoute] string id
        )
        {
            try
            {

                if (!Guid.TryParse(id, out var destinationId) || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                var response = await getDestinationLogic.GetDestination(userId, destinationId);

                if (response is null)
                {
                    return NotFound();
                }

                return Ok(response);
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}