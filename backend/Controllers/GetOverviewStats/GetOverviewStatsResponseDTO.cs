namespace Relay.Controllers.GetOverviewStats
{
    public class GetOverviewStatsResponseDTO
    {
        public required string? SuccessRatePercentage { get; set; }
        public required double? AverageLatencyMs { get; set; }
        public required double? P95LatencyMs { get; set; }
        public required int LatencySampleCount { get; set; }
    }
}
