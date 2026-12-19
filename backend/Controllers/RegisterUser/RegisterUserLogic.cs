using Relay.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Relay.Data.Models;
using Relay.Middleware;

namespace Relay.Controllers.RegisterUser
{
    public class RegisterUserLogic(
        RelayDbContext db,
        IPasswordHasher<User> passwordHasher,
        SecretGenerator secretGenerator)
    {
        private const int SqliteConstraintUnique = 2067;

        public virtual async Task<RegisterUserResponseDTO?> CreateUser(
            RegisterUserRequestDTO request
        )
        {
            var newApiKey = secretGenerator.GenerateApiKey();
            User newUser = new()
            {
                Id = Guid.NewGuid(),
                Email = request.Email,
                PasswordHash = string.Empty,
                ApiKeyHash = secretGenerator.HashApiKey(newApiKey)
            };
            newUser.PasswordHash = passwordHasher.HashPassword(newUser, request.Password);
            db.Users.Add(newUser);

            try
            {
                await db.SaveChangesAsync();
                return new RegisterUserResponseDTO
                {
                    ApiKey = newApiKey
                };
            }
            catch (DbUpdateException ex) when (
                ex.InnerException is SqliteException { SqliteExtendedErrorCode: SqliteConstraintUnique } or
                PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_Users_Email" })
            {
                db.Entry(newUser).State = EntityState.Detached;
                return null;
            }
        }
    }
}
