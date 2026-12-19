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
            [FromQuery] DateTime? dateCursor,
            [FromQuery] Guid? cursorId,
            CancellationToken cancellationToken) =>
            GetDeliveriesAsync(DeliveryStatus.InProgress, dateCursor, cursorId, cancellationToken);

        [HttpGet("deliveries/failed")]
        public Task<ActionResult<GetDeliveriesByStatusResponseDTO>> GetFailedDeliveries(
            [FromQuery] DateTime? dateCursor,
            [FromQuery] Guid? cursorId,
            CancellationToken cancellationToken) =>
            GetDeliveriesAsync(DeliveryStatus.Failed, dateCursor, cursorId, cancellationToken);

        private async Task<ActionResult<GetDeliveriesByStatusResponseDTO>> GetDeliveriesAsync(
            DeliveryStatus status,
            DateTime? dateCursor,
            Guid? cursorId,
            CancellationToken cancellationToken)
        {
            if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                return Unauthorized();
            }

            if (cursorId.HasValue && !dateCursor.HasValue) return BadRequest();

            return Ok(await getDeliveriesByStatusLogic.GetDeliveriesAsync(userId, status, cancellationToken, dateCursor, cursorId));
        }
    }
}
