using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Relay.Controllers.GetDelivery
{
    [Authorize]
    [ApiController]
    [Route("")]
    public class GetDeliveryController(GetDeliveryLogic getDeliveryLogic) : ControllerBase
    {
        [HttpGet("deliveries/{id:guid}")]
        [ProducesResponseType(StatusCodes.Status200OK, Type = typeof(GetDeliveryResponseDTO))]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        public async Task<ActionResult<GetDeliveryResponseDTO>> GetDelivery(Guid id)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            var detail = await getDeliveryLogic.GetDeliveryAsync(userId, id);
            return detail is null ? NotFound() : Ok(detail);
        }
    }
}
