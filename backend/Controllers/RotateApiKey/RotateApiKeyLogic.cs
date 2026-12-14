using Relay.Data;
using Relay.Middleware;
using Microsoft.EntityFrameworkCore;

namespace Relay.Controllers.RotateApiKey
{
    public class RotateApiKeyLogic(RelayDbContext db, SecretGenerator secretGenerator)
    {
        public virtual async Task<RotateApiKeyResponseDTO?> RotateApiKey(
            Guid userId
        )
        {

            try
            {

                var user = await db.Users.Where(u => u.Id == userId).FirstOrDefaultAsync();

                if (user is null)
                {
                    return null;
                }

                var newApiKey = secretGenerator.GenerateApiKey();

                user.ApiKeyHash = secretGenerator.HashApiKey(newApiKey);
                await db.SaveChangesAsync();

                return new RotateApiKeyResponseDTO
                {
                    ApiKey = newApiKey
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
