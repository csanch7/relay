using Microsoft.EntityFrameworkCore;
using Relay.Data;

namespace Relay.Controllers.GetDestinationList
{
    public class GetDestinationListLogic(RelayDbContext db)
    {
        public virtual async Task<GetDestinationListResponseDTO[]> GetDestinationList(Guid userId)
        {
            GetDestinationListResponseDTO[] destinations = await db.Destinations
                .AsNoTracking()
                .OrderBy(x => x.Url)
                .Where(destination => destination.UserId == userId && destination.ArchivedAtUtc == null)
                .Select(x => new GetDestinationListResponseDTO
                {
                    Id = x.Id,
                    Url = x.Url,
                    SigningSecret = x.EncryptedSigningSecret,
                    EventType = x.EventType,
                    IsActive = x.IsActive

                })
                .ToArrayAsync();

            return destinations;
        }
    }
}
