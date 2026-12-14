using System.Threading.Channels;

namespace Relay.Middleware
{
    public sealed class WebhookPublishSignal
    {
        private readonly Channel<bool> _requests = Channel.CreateBounded<bool>(
            new BoundedChannelOptions(1) { SingleReader = true, FullMode = BoundedChannelFullMode.DropWrite });

        public void RequestDrain() => _requests.Writer.TryWrite(true);

        internal ValueTask<bool> WaitForDrainAsync(CancellationToken cancellationToken) =>
            _requests.Reader.ReadAsync(cancellationToken);
    }
}
