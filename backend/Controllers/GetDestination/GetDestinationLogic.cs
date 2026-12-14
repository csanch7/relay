using Relay.Data;
using Microsoft.EntityFrameworkCore;

namespace Relay.Controllers.GetDestination
{
    public class GetDestinationLogic(RelayDbContext db)
    {
        public virtual async Task<GetDestinationResponseDTO?> GetDestination(
            Guid userId,
            Guid destinationId
        )
        {

            try
            {

                var destination = await db.Destinations.FirstOrDefaultAsync(destination =>
                    destination.Id == destinationId && destination.UserId == userId && destination.ArchivedAtUtc == null);

                if (destination == null)
                {
                    return null;
                }

                return new GetDestinationResponseDTO
                {
                    Url = destination.Url,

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
