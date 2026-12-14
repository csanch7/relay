using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.LogoutUser
{
    [ApiController]
    [Route("")]
    public class LogoutUrlController() : ControllerBase
    {

        [HttpPost("logout")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult> LogoutUser(
            CancellationToken cancellationToken)
        {
            try
            {
                await HttpContext.SignOutAsync();

                return Ok();
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
