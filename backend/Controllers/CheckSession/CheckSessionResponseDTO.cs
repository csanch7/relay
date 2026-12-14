namespace Relay.Controllers.GetUrlList
{
    public class CheckSessionResponseDTO
    {
        public required bool Authenticated { get; set; }
        public required bool Admin { get; set; }
    }
}