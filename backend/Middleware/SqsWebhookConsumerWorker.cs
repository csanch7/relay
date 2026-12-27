using System.Net;
using System.Net.Sockets;
using Amazon.Runtime;
using Amazon.SQS;
using Amazon.SQS.Model;

namespace Relay.Middleware
{
    public sealed class SqsWebhookConsumerWorker(
        IAmazonSQS client,
        IServiceScopeFactory scopeFactory,
        SqsQueueSettings settings,
        ILogger<SqsWebhookConsumerWorker> logger) : BackgroundService
    {
        // Allow time for the webhook HTTP request, response preview, and database writes.
        private const int VisibilityTimeoutSeconds = 120;
        private const int InitialRetryMilliseconds = 1000;
        private const int MaximumRetryMilliseconds = 30000;

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            var request = new ReceiveMessageRequest
            {
                MaxNumberOfMessages = 1,
                QueueUrl = settings.QueueUrl,
                VisibilityTimeout = VisibilityTimeoutSeconds
            };
            var retryMilliseconds = InitialRetryMilliseconds;
            var deliveries = new List<Task>(2);

            try
            {
                while (!stoppingToken.IsCancellationRequested)
                {
                    while (deliveries.Count == 2 || deliveries.Exists(delivery => delivery.IsCompleted))
                    {
                        var completed = await Task.WhenAny(deliveries);
                        deliveries.Remove(completed);
                        await completed;
                    }

                    ReceiveMessageResponse response;
                    try
                    {
                        response = await client.ReceiveMessageAsync(request, stoppingToken);
                    }
                    catch (Exception exception) when (!stoppingToken.IsCancellationRequested && IsTransientPollFailure(exception))
                    {
                        // Add jitter without exceeding the configured maximum delay.
                        var delay = Random.Shared.Next(retryMilliseconds * 9 / 10, retryMilliseconds + 1);
                        logger.LogWarning(exception, "SQS polling failed. Retrying in {DelayMilliseconds} ms", delay);
                        await Task.Delay(delay, stoppingToken);
                        retryMilliseconds = Math.Min(retryMilliseconds * 2, MaximumRetryMilliseconds);
                        continue;
                    }

                    retryMilliseconds = InitialRetryMilliseconds;
                    if (response.Messages is { Count: > 0 })
                    {
                        deliveries.Add(HandleDeliveryAsync(response, stoppingToken));
                    }
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
            }
            finally
            {
                await Task.WhenAll(deliveries);
            }
        }

        private async Task HandleDeliveryAsync(ReceiveMessageResponse response, CancellationToken stoppingToken)
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var deliveryHandler = scope.ServiceProvider.GetRequiredService<SqsWebhookDeliveryHandler>();
            await deliveryHandler.HandleDeliveryAsync(response, stoppingToken);
        }

        private static bool IsTransientPollFailure(Exception exception)
        {
            return exception switch
            {
                AmazonServiceException service => IsTransientStatus(service.StatusCode) ||
                    service.ErrorCode is "RequestThrottled" or "KmsThrottled" or "ThrottlingException" or "OverLimit" ||
                    (service.StatusCode == 0 && service.InnerException is { } inner && IsTransientPollFailure(inner)),
                HttpRequestException http => http.StatusCode is null || IsTransientStatus(http.StatusCode.Value),
                AmazonClientException { InnerException: { } inner } => IsTransientPollFailure(inner),
                IOException or SocketException or TimeoutException or OperationCanceledException => true,
                _ => false
            };
        }

        private static bool IsTransientStatus(HttpStatusCode status)
            => status is HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests ||
                (int)status is >= 500 and <= 599;
    }
}
