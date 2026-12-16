using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;

namespace Relay.Middleware
{
    public sealed class WebhookPublisherWorker(
        IServiceScopeFactory scopeFactory,
        WebhookPublishSignal publishSignal,
        IWebhookQueuePublisher publisher,
        ILogger<WebhookPublisherWorker> logger) : BackgroundService
    {
        private const int BatchSize = 32;
        private static readonly TimeSpan InitialRetryDelay = TimeSpan.FromSeconds(1);
        private static readonly TimeSpan MaximumRetryDelay = TimeSpan.FromSeconds(30);

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var retryDelay = InitialRetryDelay;

            publishSignal.RequestDrain();
            try
            {
                await publishSignal.WaitForDrainAsync(stoppingToken);
                while (!stoppingToken.IsCancellationRequested)
                {
                    try
                    {
                        // Complete broker setup before touching the database during outage retries.
                        await publisher.PrepareAsync(stoppingToken);
                        await PublishPendingAsync(stoppingToken);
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
                        await publisher.ResetAsync();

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
                await publisher.ResetAsync();
            }
        }

        private async Task PublishPendingAsync(CancellationToken stoppingToken)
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

                    await publisher.PublishAsync(delivery, timeout.Token);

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
    }
}
