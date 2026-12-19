using Microsoft.EntityFrameworkCore;
using Relay.Data;

namespace Relay.Controllers.GetDestinationList
{
    public class GetDestinationListLogic(RelayDbContext db)
    {
        public virtual async Task<GetDestinationListResponseDTO[]> GetDestinationList(
            Guid userId,
            Guid? cursorId = null)
        {
            var query = db.Destinations
                .AsNoTracking()
                .Where(destination => destination.UserId == userId && destination.ArchivedAtUtc == null);

            if (cursorId is Guid id)
            {
                query = query.Where(destination => destination.Id.CompareTo(id) > 0);
            }

            GetDestinationListResponseDTO[] destinations = await query
                .OrderBy(destination => destination.Id)
                .Take(16)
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
