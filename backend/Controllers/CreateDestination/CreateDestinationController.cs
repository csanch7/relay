using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Relay.Data.Enums;

namespace Relay.Controllers.CreateDestination
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class CreateDestinationController(
        CreateDestinationLogic createDestinationLogic, DestinationUrlValidator destinationUrlValidator) : ControllerBase
    {
        [HttpPost("destinations")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(CreateDestinationResponseDTO))]
        [ProducesResponseType(StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
        [ProducesResponseType(StatusCodes.Status500InternalServerError)]
        public async Task<ActionResult<CreateDestinationResponseDTO>> CreateDestination(
            [FromBody] CreateDestinationRequestDTO request,
            CancellationToken cancellationToken
        )
        {
            try
            {
                if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
                {
                    return Unauthorized();
                }

                var eventTypeError = EventTypeValidator.Validate(request.EventType);
                if (eventTypeError is not null)
                {
                    ModelState.AddModelError("eventType", eventTypeError);
                    return ValidationProblem(ModelState);
                }

                var validationError = await destinationUrlValidator.Validate(request.Url, cancellationToken);
                if (validationError is not null)
                {
                    ModelState.AddModelError("url", validationError);
                    return ValidationProblem(ModelState);
                }

                var destination = await createDestinationLogic.CreateDestination(request, userId, cancellationToken);
                return destination is null
                    ? Problem(statusCode: StatusCodes.Status429TooManyRequests,
                        detail: $"You have reached your limit of {(int)BasicTierLimits.ActiveDestinations} saved destinations. Archive one before adding another.")
                    : Ok(destination);
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                return StatusCode(StatusCodes.Status500InternalServerError);
            }
        }
    }
}
