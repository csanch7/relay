using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Relay.Controllers.GetUrlList;

namespace Relay.Controllers.CheckSession
{
    [ApiController]
    [Route("")]
    public class CheckSessionController() : ControllerBase
    {
        [AllowAnonymous]
        [HttpGet("session")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public ActionResult<CheckSessionResponseDTO> CheckSession()
        {
            try
            {
                bool isAuthenticated = User.Identity?.IsAuthenticated == true;

                return Ok(new CheckSessionResponseDTO
                {
                    Authenticated = isAuthenticated,
                    Admin = isAuthenticated && User.IsInRole("Admin")
                });
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }

        }
    }
}
