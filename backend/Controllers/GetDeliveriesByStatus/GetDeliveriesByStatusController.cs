using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Relay.Data.Enums;

namespace Relay.Controllers.GetDeliveriesByStatus
{
    [Authorize]
    [ApiController]
    public class GetDeliveriesByStatusController(GetDeliveriesByStatusLogic getDeliveriesByStatusLogic) : ControllerBase
    {
        [HttpGet("deliveries/in-progress")]
        public Task<ActionResult<GetDeliveriesByStatusResponseDTO>> GetInProgressDeliveries(
            CancellationToken cancellationToken) =>
            GetDeliveriesAsync(DeliveryStatus.InProgress, cancellationToken);

        [HttpGet("deliveries/failed")]
        public Task<ActionResult<GetDeliveriesByStatusResponseDTO>> GetFailedDeliveries(
            CancellationToken cancellationToken) =>
            GetDeliveriesAsync(DeliveryStatus.Failed, cancellationToken);

        private async Task<ActionResult<GetDeliveriesByStatusResponseDTO>> GetDeliveriesAsync(
            DeliveryStatus status,
            CancellationToken cancellationToken)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            return Ok(await getDeliveriesByStatusLogic.GetDeliveriesAsync(userId, status, cancellationToken));
        }
    }
}
