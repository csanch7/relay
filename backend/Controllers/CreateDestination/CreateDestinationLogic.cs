using System.Data;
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
        public virtual Task<CreateDestinationResponseDTO?> CreateDestination(
            CreateDestinationRequestDTO request, Guid userId, CancellationToken cancellationToken
        )
        {
            var strategy = db.CreateSerializableExecutionStrategy();
            return strategy.ExecuteAsync(
                token => CreateDestinationOnceAsync(request, userId, token), cancellationToken);
        }

        private async Task<CreateDestinationResponseDTO?> CreateDestinationOnceAsync(
            CreateDestinationRequestDTO request, Guid userId, CancellationToken cancellationToken)
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable, cancellationToken);

            var destinationCount = await db.Destinations.CountAsync(destination =>
                destination.UserId == userId && destination.ArchivedAtUtc == null, cancellationToken);
            if (destinationCount >= (int)BasicTierLimits.ActiveDestinations)
            {
                return null;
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
            await transaction.CommitAsync(cancellationToken);

            return new CreateDestinationResponseDTO
            {
                Id = newDestination.Id,
                Url = newDestination.Url,
                SigningSecret = signingSecret,
                EventType = newDestination.EventType,
                IsActive = newDestination.IsActive
            };
        }
    }
}
