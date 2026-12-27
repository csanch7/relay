using System.Diagnostics;
using System.Security.Cryptography;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Relay.Data;
using Relay.Data.Enums;
using Relay.Data.Models;
using Amazon.SQS.Model;
using Amazon.SQS;
using Relay.Controllers.CreateDestination;

namespace Relay.Middleware
{
    public sealed class SqsWebhookDeliveryHandler(
        RelayDbContext db,
        IDataProtectionProvider protectionProvider,
        IHttpClientFactory httpClientFactory,
        ILogger<SqsWebhookDeliveryHandler> logger,
        IAmazonSQS client,
        SqsQueueSettings settings
        )
    {
        public const string WebhookClientName = "RelayWebhook";
        private const int MaxAttempts = 5;
        private const int ResponsePreviewLimit = 8 * 1024;
        private static readonly TimeSpan ResponsePreviewTimeout = TimeSpan.FromSeconds(3);

        public async Task HandleDeliveryAsync(ReceiveMessageResponse receiveMessageResponse, CancellationToken stoppingToken)
        {
            try
            {
                var deliveryMessage = JsonSerializer.Deserialize<WebhookDeliveryMessage>(receiveMessageResponse.Messages[0].Body);
                if (deliveryMessage is null)
                {
                    await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                    return;
                }

                var started = await BeginAttemptAsync(receiveMessageResponse, deliveryMessage, stoppingToken);
                if (started is not { } current)
                {
                    return;
                }

                var (delivery, destination) = current;
                delivery.TotalAttempts++;
                delivery.AttemptsInCurrentRun++;
                var attempt = new DeliveryAttempt
                {
                    Id = Guid.NewGuid(),
                    DeliveryId = delivery.Id,
                    AttemptNumber = delivery.TotalAttempts,
                    RequestSignature = "",
                    RequestTimestamp = ""
                };

                var startedAt = Stopwatch.GetTimestamp();
                HttpStatusCode? statusCode = null;
                var retryableTransportFailure = false;
                try
                {
                    var signedRequest = BuildSignedRequest(deliveryMessage, destination.Url);
                    using var request = signedRequest.Request;
                    attempt.RequestTimestamp = signedRequest.Timestamp;
                    attempt.RequestSignature = signedRequest.Signature;

                    using var client = httpClientFactory.CreateClient(WebhookClientName);
                    using var response = await client.SendAsync(
                        request, HttpCompletionOption.ResponseHeadersRead, stoppingToken);
                    statusCode = response.StatusCode;
                    attempt.Outcome = statusCode.ToString();
                    attempt.ResponseBodyPreview = await ReadResponsePreviewAsync(response.Content, stoppingToken);
                }
                catch (OperationCanceledException exception) when (
                    !stoppingToken.IsCancellationRequested &&
                    exception.InnerException is TimeoutException)
                {
                    retryableTransportFailure = true;
                    attempt.Outcome = "Request timed out";
                    logger.LogWarning(exception, "Webhook delivery {DeliveryId} timed out", delivery.Id);
                }
                catch (HttpRequestException exception) when (
                    exception.InnerException is WebhookDestinationRejectedException)
                {
                    attempt.Outcome = "Webhook destination blocked";
                    logger.LogWarning("Webhook destination blocked for delivery {DeliveryId}: {Reason}",
                        delivery.Id, exception.InnerException.Message);
                }
                catch (HttpRequestException exception) when (
                exception.HttpRequestError == HttpRequestError.ConnectionError)
                {
                    retryableTransportFailure = true;
                    attempt.Outcome = "Could not connect to the endpoint";
                    logger.LogWarning(exception,
                        "Could not connect to the webhook endpoint for delivery {DeliveryId}",
                        delivery.Id);
                }
                catch (Exception exception) when (
                    exception is HttpRequestException or InvalidOperationException or CryptographicException or UriFormatException ||
                    exception is OperationCanceledException && !stoppingToken.IsCancellationRequested)
                {
                    attempt.Outcome = "Webhook attempt failed";
                    logger.LogWarning(exception, "Webhook delivery {DeliveryId} failed", delivery.Id);
                }

                attempt.DurationMs = Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;
                var delivered = statusCode is >= HttpStatusCode.OK and < HttpStatusCode.MultipleChoices;
                var retryable = retryableTransportFailure ||
                    statusCode is HttpStatusCode.TooManyRequests or >= HttpStatusCode.InternalServerError and <= HttpStatusCode.NetworkAuthenticationRequired;
                var retryDelay = await CompleteAttemptAsync(delivery, attempt, delivered, retryable, stoppingToken);

                if (delivered)
                {
                    await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                }
                else if (retryDelay is TimeSpan delay)
                {
                    var visibilityRequest = new ChangeMessageVisibilityRequest
                    {
                        QueueUrl = settings.QueueUrl,
                        ReceiptHandle = receiveMessageResponse.Messages[0].ReceiptHandle,
                        VisibilityTimeout = (int)delay.TotalSeconds
                    };

                    await client.ChangeMessageVisibilityAsync(visibilityRequest, stoppingToken);

                }
                else
                {
                    await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                }
            }
            catch (JsonException exception)
            {
                logger.LogWarning(exception, "Deleting an invalid SQS delivery message");
                await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {

            }
            catch (Exception exception)
            {
                logger.LogError(exception,
                    "Could not process an SQS delivery message. Leaving it in the queue for redelivery");
            }
        }

        private async Task<(WebhookDelivery Delivery, Destination Destination)?> BeginAttemptAsync(
            ReceiveMessageResponse receiveMessageResponse, WebhookDeliveryMessage message, CancellationToken stoppingToken)
        {
            await using var transaction = await db.Database.BeginTransactionAsync(stoppingToken);
            var currentRun = WebhookAttemptClaim.PendingRun(db, message);
            if (!await WebhookAttemptClaim.TryAcquireAsync(currentRun, stoppingToken))
            {
                var stillPending = await currentRun.AnyAsync(stoppingToken);
                await transaction.CommitAsync(stoppingToken);
                if (!stillPending)
                {
                    await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                }
                return null;
            }

            // Load after claiming so EF tracks the new ownership token for completion.
            var delivery = await currentRun.SingleAsync(stoppingToken);
            var destination = await db.Destinations.AsNoTracking().FirstOrDefaultAsync(
                destination => destination.Id == delivery.DestinationId, stoppingToken);
            if (destination is null)
            {
                await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                return null;
            }

            if (destination.ArchivedAtUtc is not null || delivery.AttemptsInCurrentRun >= MaxAttempts)
            {
                WebhookAttemptClaim.Clear(delivery);
                delivery.Status = DeliveryStatus.Failed;
                if (destination.ArchivedAtUtc is not null)
                {
                    MarkDestinationArchived(delivery);
                }

                await db.SaveChangesAsync(stoppingToken);
                await transaction.CommitAsync(stoppingToken);
                await DeleteMessageAsync(receiveMessageResponse, stoppingToken);
                return null;
            }

            await transaction.CommitAsync(stoppingToken);
            return (delivery, destination);
        }

        private async Task<TimeSpan?> CompleteAttemptAsync(
            WebhookDelivery delivery, DeliveryAttempt attempt, bool delivered, bool retryable, CancellationToken stoppingToken)
        {
            // Recheck archival after the HTTP call and before committing any retry.
            await using var transaction = await db.Database.BeginTransactionAsync(stoppingToken);
            // EF checks the original claim ID on save. A superseded attempt rolls back with its history entry.
            WebhookAttemptClaim.Clear(delivery);
            TimeSpan? retryDelay = null;

            if (delivered)
            {
                delivery.Status = DeliveryStatus.Delivered;
                delivery.DeliveredAt = DateTime.Now;
            }
            else if (await db.Destinations.AnyAsync(destination =>
                destination.Id == delivery.DestinationId && destination.ArchivedAtUtc != null, stoppingToken))
            {
                MarkDestinationArchived(delivery);
            }
            else if (retryable && delivery.AttemptsInCurrentRun < MaxAttempts)
            {
                var delay = WebhookRetrySchedule.GetDelay(delivery.AttemptsInCurrentRun);
                attempt.RetryScheduledFor = DateTime.UtcNow + delay;
                retryDelay = delay;
            }
            else
            {
                delivery.Status = DeliveryStatus.Failed;
            }

            db.DeliveryAttempts.Add(attempt);
            await db.SaveChangesAsync(stoppingToken);
            await transaction.CommitAsync(stoppingToken);
            return retryDelay;
        }

        private static void MarkDestinationArchived(WebhookDelivery delivery)
        {
            delivery.Status = DeliveryStatus.Failed;
            delivery.FailureReason = WebhookDelivery.DestinationArchivedReason;
            if (delivery.PublishState == PublishState.Pending)
            {
                delivery.PublishState = PublishState.Canceled;
            }
        }

        private static async Task<string> ReadResponsePreviewAsync(HttpContent content, CancellationToken stoppingToken)
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            timeout.CancelAfter(ResponsePreviewTimeout);

            try
            {
                await using var body = await content.ReadAsStreamAsync(timeout.Token);
                var buffer = new byte[ResponsePreviewLimit + 1];
                var bytesRead = await body.ReadAtLeastAsync(
                    buffer, buffer.Length, throwOnEndOfStream: false, cancellationToken: timeout.Token);
                using var preview = new MemoryStream(buffer, 0, Math.Min(bytesRead, ResponsePreviewLimit));
                using var reader = new StreamReader(preview, GetResponseEncoding(content));
                var text = reader.ReadToEnd();
                return bytesRead > ResponsePreviewLimit ? text + "\n[Response body truncated]" : text;
            }
            catch (OperationCanceledException) when (!stoppingToken.IsCancellationRequested && timeout.IsCancellationRequested)
            {
                return "[Response body preview timed out]";
            }
            catch (Exception exception) when (exception is IOException or HttpRequestException)
            {
                return "[Response body could not be read]";
            }
        }

        private static Encoding GetResponseEncoding(HttpContent content)
        {
            var charset = content.Headers.ContentType?.CharSet?.Trim('"');
            if (string.IsNullOrEmpty(charset))
            {
                return Encoding.UTF8;
            }

            try
            {
                return Encoding.GetEncoding(charset);
            }
            catch (Exception exception) when (exception is ArgumentException or NotSupportedException)
            {
                return Encoding.UTF8;
            }
        }

        private (string Timestamp, string Signature, HttpRequestMessage Request) BuildSignedRequest(
            WebhookDeliveryMessage deliveryMessage, string destinationUrl)
        {
            var protector = protectionProvider.CreateProtector("Relay.DestinationSigningSecret");
            var signingSecret = protector.Unprotect(deliveryMessage.EncryptedSigningSecret);
            var payload = JsonSerializer.SerializeToUtf8Bytes(deliveryMessage.Payload);
            var (timestamp, signature) = WebhookSignature.Create(DateTimeOffset.UtcNow, payload, signingSecret);

            var request = new HttpRequestMessage(HttpMethod.Post, destinationUrl)
            {
                Content = new ByteArrayContent(payload)
            };
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            request.Headers.Add("Relay-Delivery-Id", deliveryMessage.DeliveryId.ToString("D"));
            request.Headers.Add("Relay-Delivery-Run", deliveryMessage.DeliveryRun.ToString(System.Globalization.CultureInfo.InvariantCulture));
            request.Headers.Add("Relay-Timestamp", timestamp);
            request.Headers.Add("Relay-Signature", signature);
            return (timestamp, signature, request);
        }

        private async Task DeleteMessageAsync(ReceiveMessageResponse receiveMessageResponse, CancellationToken stoppingToken)
        {
            var deleteMessageRequest = new DeleteMessageRequest
            {
                QueueUrl = settings.QueueUrl,
                ReceiptHandle = receiveMessageResponse.Messages[0].ReceiptHandle,
            };

            await client.DeleteMessageAsync(deleteMessageRequest, stoppingToken);
        }
    }
}
