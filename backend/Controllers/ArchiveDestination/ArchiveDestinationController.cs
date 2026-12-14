using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.ArchiveDestination
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class ArchiveDestinationController(ArchiveDestinationLogic archiveDestinationLogic) : ControllerBase
    {
        [HttpDelete("destinations/{destinationId}")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<ActionResult> ArchiveDestination(
            [FromRoute] Guid destinationId, CancellationToken cancellationToken)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            return await archiveDestinationLogic.ArchiveDestination(destinationId, userId, cancellationToken)
                ? Ok()
                : NotFound();
        }
    }
}
