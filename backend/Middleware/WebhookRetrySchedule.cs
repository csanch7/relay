namespace Relay.Middleware
{
    public static class WebhookRetrySchedule
    {
        public static TimeSpan GetDelay(int attemptsInCurrentRun)
        {
            return attemptsInCurrentRun switch
            {
                2 => TimeSpan.FromSeconds(30),
                3 => TimeSpan.FromMinutes(2),
                4 => TimeSpan.FromMinutes(10),
                _ => TimeSpan.Zero
            };
        }
    }
}