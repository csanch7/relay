using System.Net;
using System.Text.Json;
using Amazon.SQS;
using Amazon.SQS.Model;

namespace Relay.Middleware
{
    public sealed class SqsWebhookPublisher(
        IAmazonSQS client,
        SqsQueueSettings settings) : IWebhookQueuePublisher
    {
        public async Task PublishAsync(WebhookDeliveryMessage message, CancellationToken cancellationToken)
        {
            var sendMessageRequest = new SendMessageRequest
            {
                MessageBody = JsonSerializer.Serialize(message),
                QueueUrl = settings.QueueUrl,
            };

            var response = await client.SendMessageAsync(sendMessageRequest, cancellationToken);
            if (response.HttpStatusCode != HttpStatusCode.OK || string.IsNullOrEmpty(response.MessageId))
            {
                throw new InvalidOperationException(
                    $"SQS did not confirm delivery {message.DeliveryId} (HTTP {response.HttpStatusCode}, message ID: {response.MessageId ?? "(missing)"}).");
            }
        }
    }
}
