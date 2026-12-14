using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Models;

namespace Relay.Controllers.LoginUser
{
    public sealed class LoginUserLogic(
        RelayDbContext db,
        IPasswordHasher<User> passwordHasher)
    {
        public async Task<ClaimsPrincipal?> ValidateUser(
            LoginUserRequestDTO request,
            CancellationToken cancellationToken)
        {
            var user = await db.Users
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    user => user.Email == request.Email,
                    cancellationToken);

            if (user is null)
            {
                return null;
            }

            var result = passwordHasher.VerifyHashedPassword(
                user,
                user.PasswordHash,
                request.Password);

            if (result == PasswordVerificationResult.Failed)
            {
                return null;
            }

            Claim[] claims =
            [
                new(ClaimTypes.NameIdentifier, user.Id.ToString()),
                new(ClaimTypes.Role, "User")
            ];

            var identity = new ClaimsIdentity(
                claims,
                CookieAuthenticationDefaults.AuthenticationScheme);

            return new ClaimsPrincipal(identity);
        }
    }
}