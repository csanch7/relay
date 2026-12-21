using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace Relay.Controllers.GetDestinationList
{

    [Authorize]
    [ApiController]
    [Route("")]
    public class GetDestinationListController(GetDestinationListLogic getDestinationListLogic) : ControllerBase
    {
        [Authorize]
        [HttpGet("destinations")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(GetDestinationListResponseDTO))]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<GetDestinationListResponseDTO[]>> GetDestinationList(
            [FromQuery] Guid? cursorId,
            [FromQuery] string? searchText)
        {
            try
            {
                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                return Ok(await getDestinationListLogic.GetDestinationList(userId, cursorId, searchText));
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
