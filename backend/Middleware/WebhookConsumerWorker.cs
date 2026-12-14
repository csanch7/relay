using RabbitMQ.AMQP.Client;
using RabbitMQ.AMQP.Client.Impl;

namespace Relay.Middleware
{
    public sealed class WebhookConsumerWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<WebhookConsumerWorker> logger) : BackgroundService
    {
        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var settings = ConnectionSettingsBuilder.Create()
                .Uri(new Uri(RelayQueue.BrokerUri))
                .ContainerId("relay-consumer")
                .Build();

            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    await ConsumeAsync(settings, stoppingToken);
                    await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
            }
        }

        private async Task ConsumeAsync(ConnectionSettings settings, CancellationToken stoppingToken)
        {
            var environment = AmqpEnvironment.Create(settings);
            try
            {
                var connection = await environment.CreateConnectionAsync(stoppingToken);
                await connection.Management().Queue(RelayQueue.QueueName).Type(QueueType.QUORUM).DeclareAsync();
                await connection.ConsumerBuilder()
                    .Queue(RelayQueue.QueueName)
                    .MessageHandler(async (context, message) =>
                    {
                        await using var scope = scopeFactory.CreateAsyncScope();
                        var deliveryHandler = scope.ServiceProvider.GetRequiredService<WebhookDeliveryHandler>();
                        await deliveryHandler.HandleDeliveryAsync(context, message, stoppingToken);
                    })
                    .BuildAndStartAsync();

                await Task.Delay(Timeout.InfiniteTimeSpan, stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(exception, "RabbitMQ consumer unavailable. Retrying in five seconds");
            }
            finally
            {
                try
                {
                    await environment.CloseAsync();
                }
                catch (Exception exception)
                {
                    logger.LogWarning(exception, "Could not close the RabbitMQ consumer environment");
                }
            }
        }
    }
}
