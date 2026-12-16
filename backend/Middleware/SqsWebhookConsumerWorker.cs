using Amazon.SQS;
using Amazon.SQS.Model;

namespace Relay.Middleware
{
    public sealed class SqsWebhookConsumerWorker(
        IAmazonSQS client,
        IServiceScopeFactory scopeFactory,
        SqsQueueSettings settings) : BackgroundService
    {
        // Allow time for the webhook HTTP request, response preview, and database writes.
        private const int VisibilityTimeoutSeconds = 120;

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    await ConsumeAsync(stoppingToken);
                    await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
            }
        }

        private async Task ConsumeAsync(CancellationToken stoppingToken)
        {
            var receiveMessageRequest = new ReceiveMessageRequest
            {
                MaxNumberOfMessages = 1,
                QueueUrl = settings.QueueUrl,
                VisibilityTimeout = VisibilityTimeoutSeconds,
                WaitTimeSeconds = 0,
            };

            var receiveMessageResponse = await client.ReceiveMessageAsync(receiveMessageRequest, stoppingToken);
            if (receiveMessageResponse.Messages is not { Count: > 0 })
            {
                return;
            }

            await using var scope = scopeFactory.CreateAsyncScope();
            var deliveryHandler = scope.ServiceProvider.GetRequiredService<SqsWebhookDeliveryHandler>();
            await deliveryHandler.HandleDeliveryAsync(receiveMessageResponse, stoppingToken);
        }
    }
}
