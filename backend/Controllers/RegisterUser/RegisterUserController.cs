using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Relay.Middleware;
using System.Text.RegularExpressions;

namespace Relay.Controllers.RegisterUser
{
    [ApiController]
    [Route("")]
    public class RegisterUserController(RegisterUserLogic registerUserLogic) : ControllerBase
    {
        private const string PasswordSpecialCharacters = "!@#$%^&*()_-+=[{]};:,.?";

        [HttpPost("register")]
        [EnableRateLimiting(RelayRateLimits.Register)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status409Conflict)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<RegisterUserResponseDTO>> Register(
            [FromBody] RegisterUserRequestDTO request
        )
        {
            if (string.IsNullOrEmpty(request.Email) ||
                request.Email.Length > CredentialLimits.EmailLength ||
                !Regex.IsMatch(request.Email, @"\A[^\s@]+@[^\s@]+\.[^\s@]+\z"))
            {
                ModelState.AddModelError("email", "Enter a valid email address.");
                return ValidationProblem(ModelState);
            }

            if (request.Password is { Length: > CredentialLimits.PasswordLength })
            {
                ModelState.AddModelError("password", "Password must be 256 characters or fewer.");
                return ValidationProblem(ModelState);
            }

            if (string.IsNullOrEmpty(request.Password) ||
                request.Password.Length < 12 ||
                !request.Password.Any(character => character is >= 'A' and <= 'Z') ||
                !request.Password.Any(character => character is >= 'a' and <= 'z') ||
                !request.Password.Any(character => character is >= '0' and <= '9') ||
                !request.Password.Any(PasswordSpecialCharacters.Contains))
            {
                ModelState.AddModelError("password", "Password does not meet the requirements.");
                return ValidationProblem(ModelState);
            }

            try
            {
                RegisterUserResponseDTO? response = await registerUserLogic.CreateUser(request);

                if (response is null)
                {
                    return Conflict("An account with that email already exists.");
                }

                return Ok(response);
            }
            catch (Exception)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
