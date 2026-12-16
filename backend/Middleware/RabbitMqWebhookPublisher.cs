using System.Text.Json;
using RabbitMQ.AMQP.Client;
using RabbitMQ.AMQP.Client.Impl;

namespace Relay.Middleware
{
    public sealed class RabbitMqWebhookPublisher(
        WebhookPublishSignal publishSignal,
        ILogger<RabbitMqWebhookPublisher> logger) : IWebhookQueuePublisher
    {
        private IPublisher? _publisher;
        private IEnvironment? _environment;

        public async Task PrepareAsync(CancellationToken cancellationToken)
        {
            await GetPublisherAsync(cancellationToken);
        }

        public async Task PublishAsync(WebhookDeliveryMessage message, CancellationToken cancellationToken)
        {
            var publisher = await GetPublisherAsync(cancellationToken);
            var amqpMessage = new AmqpMessage(JsonSerializer.SerializeToUtf8Bytes(message));
            var result = await publisher.PublishAsync(amqpMessage, cancellationToken);
            if (result.Outcome.State != OutcomeState.Accepted)
            {
                throw new InvalidOperationException(
                    $"RabbitMQ returned {result.Outcome.State} for delivery {message.DeliveryId}.");
            }
        }

        public async Task ResetAsync()
        {
            if (_publisher is not null)
            {
                _publisher.ChangeState -= OnPublisherStateChanged;
                _publisher = null;
            }

            var environment = _environment;
            _environment = null;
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

        private async Task<IPublisher> GetPublisherAsync(CancellationToken cancellationToken)
        {
            if (_publisher is { State: State.Open } openPublisher)
            {
                return openPublisher;
            }

            await ResetAsync();
            var settings = ConnectionSettingsBuilder.Create()
                .Uri(new Uri(RelayQueue.BrokerUri))
                .ContainerId("relay-publisher")
                .Build();

            _environment = AmqpEnvironment.Create(settings);
            var connection = await _environment.CreateConnectionAsync(cancellationToken);
            await connection.Management().Queue(RelayQueue.QueueName).Type(QueueType.QUORUM).DeclareAsync();
            _publisher = await connection.PublisherBuilder().Queue(RelayQueue.QueueName).BuildAsync(cancellationToken);
            _publisher.ChangeState += OnPublisherStateChanged;
            return _publisher;
        }

        private void OnPublisherStateChanged(object sender, State previous, State current, Error? error)
        {
            if (current == State.Open)
            {
                publishSignal.RequestDrain();
            }
        }
    }
}
