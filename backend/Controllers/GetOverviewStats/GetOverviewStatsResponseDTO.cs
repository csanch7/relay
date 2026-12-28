namespace Relay.Controllers.GetOverviewStats
{
    public class GetOverviewStatsResponseDTO
    {
        public required string? SuccessRatePercentage { get; set; }
        public required double? AverageLatencyMs { get; set; }
        public required double? P95LatencyMs { get; set; }
        public required int LatencySampleCount { get; set; }
        public required int DailyDeliveryLimit { get; set; }
        public required int DailyDeliveriesRemaining { get; set; }
        public required int MonthlyDeliveryLimit { get; set; }
        public required int MonthlyDeliveriesRemaining { get; set; }
    }
}
