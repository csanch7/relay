using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.UpdateDestinationActivity
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class UpdateDestinationActivityController(UpdateDestinationActivityLogic updateDestinationActivityLogic) : ControllerBase
    {
        [HttpPost("destinations/{id}/toggle")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(UpdateDestinationActivityResponseDTO))]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<UpdateDestinationActivityResponseDTO>> HandleUpdateDestinationActivity(
            [FromRoute] string id
        )
        {
            try
            {

                if (!Guid.TryParse(id, out var destinationId) || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                var response = await updateDestinationActivityLogic.ToggleDestinationActivityAsync(userId, destinationId);

                return response == null ? NotFound() : Ok(response);

            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}