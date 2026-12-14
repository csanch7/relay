using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RabbitMQ.AMQP.Client;
using RabbitMQ.AMQP.Client.Impl;
using Relay.Data;
using Relay.Data.Enums;

namespace Relay.Middleware
{
    public sealed class WebhookPublisherWorker(
        IServiceScopeFactory scopeFactory,
        WebhookPublishSignal publishSignal,
        ILogger<WebhookPublisherWorker> logger) : BackgroundService
    {
        private const int BatchSize = 32;
        private static readonly TimeSpan InitialRetryDelay = TimeSpan.FromSeconds(1);
        private static readonly TimeSpan MaximumRetryDelay = TimeSpan.FromSeconds(30);

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var settings = ConnectionSettingsBuilder.Create()
                .Uri(new Uri(RelayQueue.BrokerUri))
                .ContainerId("relay-publisher")
                .Build();

            var retryDelay = InitialRetryDelay;
            IEnvironment? environment = null;
            IPublisher? publisher = null;

            publishSignal.RequestDrain();
            try
            {
                await publishSignal.WaitForDrainAsync(stoppingToken);
                while (!stoppingToken.IsCancellationRequested)
                {
                    try
                    {
                        if (publisher is not { State: State.Open })
                        {
                            // Complete broker setup before touching the database during outage retries.
                            await CloseEnvironment(environment);
                            environment = AmqpEnvironment.Create(settings);
                            var connection = await environment.CreateConnectionAsync(stoppingToken);
                            await connection.Management().Queue(RelayQueue.QueueName).Type(QueueType.QUORUM).DeclareAsync();
                            publisher = await connection.PublisherBuilder().Queue(RelayQueue.QueueName).BuildAsync();
                            publisher.ChangeState += OnPublisherStateChanged;
                        }

                        await PublishPendingAsync(publisher, stoppingToken);
                        retryDelay = InitialRetryDelay;
                        await publishSignal.WaitForDrainAsync(stoppingToken);
                    }
                    catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                    {
                        break;
                    }
                    catch (Exception exception)
                    {
                        logger.LogWarning(exception, "Could not publish pending deliveries. Retrying in {Delay}", retryDelay);
                        await CloseEnvironment(environment);
                        environment = null;
                        publisher = null;

                        await Task.Delay(retryDelay, stoppingToken);
                        retryDelay = TimeSpan.FromSeconds(Math.Min(
                            retryDelay.TotalSeconds * 2, MaximumRetryDelay.TotalSeconds));
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
            }
            finally
            {
                await CloseEnvironment(environment);
            }
        }

        private void OnPublisherStateChanged(object sender, State previous, State current, Error? error)
        {
            if (current == State.Open)
            {
                publishSignal.RequestDrain();
            }
        }

        private async Task PublishPendingAsync(IPublisher publisher, CancellationToken stoppingToken)
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<RelayDbContext>();

            while (!stoppingToken.IsCancellationRequested)
            {
                var batch = await ReadPendingBatchAsync(db, stoppingToken);
                if (batch.Length == 0)
                {
                    return;
                }

                foreach (var delivery in batch)
                {
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                    timeout.CancelAfter(TimeSpan.FromSeconds(10));

                    var message = new AmqpMessage(JsonSerializer.SerializeToUtf8Bytes(delivery));
                    var result = await publisher.PublishAsync(message, timeout.Token);
                    if (result.Outcome.State != OutcomeState.Accepted)
                    {
                        throw new InvalidOperationException(
                            $"RabbitMQ returned {result.Outcome.State} for delivery {delivery.DeliveryId}.");
                    }

                    await db.Deliveries
                        .Where(evt => evt.Id == delivery.DeliveryId && evt.DeliveryRun == delivery.DeliveryRun &&
                            evt.PublishState == PublishState.Pending)
                        .ExecuteUpdateAsync(
                            setters => setters.SetProperty(evt => evt.PublishState, PublishState.Published),
                            stoppingToken);
                }
            }
        }

        private static Task<WebhookDeliveryMessage[]> ReadPendingBatchAsync(
            RelayDbContext db, CancellationToken cancellationToken)
        {
            var pending =
                from delivery in db.Deliveries.AsNoTracking()
                join destination in db.Destinations on delivery.DestinationId equals destination.Id
                where delivery.PublishState == PublishState.Pending && destination.ArchivedAtUtc == null
                orderby delivery.CreatedAt, delivery.Id
                select new WebhookDeliveryMessage
                {
                    DeliveryId = delivery.Id,
                    DeliveryRun = delivery.DeliveryRun,
                    EventType = delivery.EventType,
                    Payload = delivery.Payload,
                    EncryptedSigningSecret = destination.EncryptedSigningSecret
                };

            return pending.Take(BatchSize).ToArrayAsync(cancellationToken);
        }

        private async Task CloseEnvironment(IEnvironment? environment)
        {
            if (environment is null)
            {
                return;
            }

            try
            {
                await environment.CloseAsync();
            }
            catch (Exception exception)
            {
                logger.LogWarning(exception, "Could not close the RabbitMQ publishing environment");
            }
        }
    }
}
