using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.LoginUser
{
    [ApiController]
    [Route("")]
    public class LoginUserController(LoginUserLogic loginUserLogic) : ControllerBase
    {

        [HttpPost("login")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> LoginUser(
            [FromBody] LoginUserRequestDTO request,
            CancellationToken cancellationToken)
        {
            try
            {
                var principal = await loginUserLogic.ValidateUser(
                request,
                cancellationToken);

                if (principal is null)
                {
                    return Unauthorized();
                }

                await HttpContext.SignInAsync(
                    CookieAuthenticationDefaults.AuthenticationScheme,
                    principal,
                    new AuthenticationProperties
                    {
                        IsPersistent = true
                    });

                return Ok();
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}