namespace Relay.Middleware
{
    public interface IWebhookQueuePublisher
    {
        Task PrepareAsync(CancellationToken cancellationToken) => Task.CompletedTask;

        /// <summary>Publishes a delivery and completes once the queue has accepted it.</summary>
        Task PublishAsync(
            WebhookDeliveryMessage message,
            CancellationToken cancellationToken);

        Task ResetAsync() => Task.CompletedTask;
    }
}
