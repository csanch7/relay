namespace Relay.Middleware
{
    internal static class RelayQueue
    {
        public static readonly string BrokerUri = Env.GetRequiredSetting("RELAY_QUEUE_BROKER_URI");
        public static readonly string QueueName = Env.GetRequiredSetting("RELAY_QUEUE_NAME");

    }
}
