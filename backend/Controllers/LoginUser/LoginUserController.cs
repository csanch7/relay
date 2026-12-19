using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Relay.Middleware;

namespace Relay.Controllers.LoginUser
{
    [ApiController]
    [Route("")]
    public class LoginUserController(LoginUserLogic loginUserLogic, LoginFailureThrottle failureThrottle) : ControllerBase
    {

        [HttpPost("login")]
        [EnableRateLimiting(RelayRateLimits.Login)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status401Unauthorized)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<IActionResult> LoginUser(
            [FromBody] LoginUserRequestDTO request,
            CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(request.Email) || request.Email.Length > CredentialLimits.EmailLength)
            {
                return Unauthorized();
            }

            var loginKey = request.Email.Trim().ToUpperInvariant();
            if (failureThrottle.GetRetryAfter(loginKey) is TimeSpan retryAfter)
            {
                RelayRateLimits.SetRetryAfter(Response, retryAfter);
                return StatusCode(StatusCodes.Status429TooManyRequests);
            }

            try
            {
                if (string.IsNullOrEmpty(request.Password) || request.Password.Length > CredentialLimits.PasswordLength)
                {
                    failureThrottle.RecordFailure(loginKey);
                    return Unauthorized();
                }

                var principal = await loginUserLogic.ValidateUser(
                request,
                cancellationToken);

                if (principal is null)
                {
                    failureThrottle.RecordFailure(loginKey);
                    return Unauthorized();
                }

                failureThrottle.Reset(loginKey);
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
