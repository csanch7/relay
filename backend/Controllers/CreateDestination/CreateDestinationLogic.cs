using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Data.Models;
using Relay.Middleware;

namespace Relay.Controllers.CreateDestination
{
    public class CreateDestinationLogic(RelayDbContext db, IDataProtectionProvider protectionProvider)
    {
        public virtual async Task<CreateDestinationResponseDTO> CreateDestination(
            CreateDestinationRequestDTO request, Guid userId, CancellationToken cancellationToken
        )
        {

            try
            {

                var destCount = await db.Destinations.CountAsync(d => d.UserId == userId, cancellationToken: cancellationToken);

                if (destCount >= (int)BasicTierLimits.ActiveDestinations)
                {
                    throw new Exception("You have hit the active destination limit. Please remove one to add another.");
                }

                string signingSecret = new SecretGenerator().GenerateSigningSecret();
                var protector = protectionProvider.CreateProtector("Relay.DestinationSigningSecret");
                Destination newDestination = new()
                {
                    Id = Guid.NewGuid(),
                    UserId = userId,
                    Url = request.Url,
                    EventType = request.EventType,
                    EncryptedSigningSecret = protector.Protect(signingSecret),
                    IsActive = true
                };

                db.Destinations.Add(newDestination);
                await db.SaveChangesAsync(cancellationToken);

                return new CreateDestinationResponseDTO
                {
                    Id = newDestination.Id,
                    Url = newDestination.Url,
                    SigningSecret = signingSecret,
                    EventType = newDestination.EventType,
                    IsActive = newDestination.IsActive
                };
            }

            catch (Exception ex)
            {
                Console.WriteLine($"Error: {ex}");
                throw;
            }

        }
    }
}
