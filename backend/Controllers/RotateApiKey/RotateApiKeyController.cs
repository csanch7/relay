using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Relay.Middleware;

namespace Relay.Controllers.RotateApiKey
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class RotateApiKeyController(RotateApiKeyLogic rotateApiKeyLogic) : ControllerBase
    {
        [HttpPost("user/api-key")]
        [EnableRateLimiting(RelayRateLimits.RotateApiKey)]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(RotateApiKeyResponseDTO))]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<RotateApiKeyResponseDTO>> HandleRotateApiKey()
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            try
            {
                var response = await rotateApiKeyLogic.RotateApiKey(userId);
                return response == null ? NotFound() : Ok(response);
            }
            catch (Exception e)
            {
                System.Console.WriteLine(e);
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
