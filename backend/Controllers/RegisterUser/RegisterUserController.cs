using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Relay.Middleware;

namespace Relay.Controllers.RegisterUser
{
    [ApiController]
    [Route("")]
    public class RegisterUserController(RegisterUserLogic registerUserLogic) : ControllerBase
    {
        [HttpPost("register")]
        [EnableRateLimiting(RelayRateLimits.Register)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<RegisterUserResponseDTO>> Register(
            [FromBody] RegisterUserRequestDTO request
        )
        {
            try
            {
                RegisterUserResponseDTO response = await registerUserLogic.CreateUser(request);

                if (response is null)
                {
                    return Conflict(response);
                }
                ;

                return Ok(response);
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
