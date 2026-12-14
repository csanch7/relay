namespace Relay.Controllers.RegisterUser
{
    public class RegisterUserRequestDTO
    {
        public required string Email { get; set; }
        public required string Password { get; set; }
    }
}