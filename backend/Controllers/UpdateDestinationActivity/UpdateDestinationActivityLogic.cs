using Relay.Data;
using Microsoft.EntityFrameworkCore;

namespace Relay.Controllers.UpdateDestinationActivity
{
    public class UpdateDestinationActivityLogic(RelayDbContext db)
    {
        public virtual async Task<UpdateDestinationActivityResponseDTO?> ToggleDestinationActivityAsync(
            Guid userId,
            Guid destinationId
        )
        {

            try
            {
 
                await using var transaction = await db.BeginAccountTransactionAsync(userId, CancellationToken.None);
                var destination = await db.Destinations.FirstOrDefaultAsync(destination =>
                    destination.Id == destinationId && destination.UserId == userId && destination.ArchivedAtUtc == null);

                if (destination is null)
                {
                    return null;
                }

                destination.IsActive = !destination.IsActive;

                await db.SaveChangesAsync();
                await transaction.CommitAsync();

                return new UpdateDestinationActivityResponseDTO
                {
                    IsActive = destination.IsActive,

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
