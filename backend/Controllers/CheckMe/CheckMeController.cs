using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Relay.Data;

namespace Relay.Controllers.CheckMe
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class CheckMeController(RelayDbContext db) : ControllerBase
    {
        [HttpGet("me")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<CheckMeResponseDTO>> CheckMe(CancellationToken cancellationToken)
        {
            try
            {
                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                var profile = await db.Users
                    .Where(user => user.Id == userId)
                    .Select(user => new CheckMeResponseDTO { Id = user.Id })
                    .SingleOrDefaultAsync(cancellationToken);

                if (profile is null)
                {
                    return Unauthorized();
                }

                return Ok(profile);
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
