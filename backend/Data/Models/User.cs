namespace Relay.Data.Models
{
    public sealed class User
    {
        public required Guid Id { get; set; }
        public required string Email { get; set; }
        public required string PasswordHash { get; set; }
        public required string ApiKeyHash { get; set; }
    }
}