using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.RegisterUser
{
    [ApiController]
    [Route("")]
    public class RegisterUserController(RegisterUserLogic registerUserLogic) : ControllerBase
    {
        [HttpPost("register")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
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
