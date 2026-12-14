namespace Relay.Middleware
{
    internal static class RelayQueue
    {
        public static readonly string BrokerUri = GetRequiredSetting("RELAY_QUEUE_BROKER_URI");
        public static readonly string QueueName = GetRequiredSetting("RELAY_QUEUE_NAME");

        private static string GetRequiredSetting(string name)
        {
            var value = Environment.GetEnvironmentVariable(name);
            return string.IsNullOrWhiteSpace(value)
                ? throw new InvalidOperationException($"Set the {name} environment variable before starting Relay.")
                : value;
        }
    }
}
