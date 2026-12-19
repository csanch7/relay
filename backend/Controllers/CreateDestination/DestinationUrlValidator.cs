using System.Net;
using System.Net.Sockets;

namespace Relay.Controllers.CreateDestination
{
    public sealed class DestinationUrlValidator(IHostEnvironment environment, IConfiguration configuration)
    {
        private const string PublicAddressError = "The endpoint must resolve to public IP addresses.";
        private static readonly IPNetwork[] NonPublicIpv4 = [
            IPNetwork.Parse("0.0.0.0/8"), IPNetwork.Parse("10.0.0.0/8"), IPNetwork.Parse("100.64.0.0/10"),
            IPNetwork.Parse("127.0.0.0/8"), IPNetwork.Parse("169.254.0.0/16"), IPNetwork.Parse("172.16.0.0/12"),
            IPNetwork.Parse("192.0.0.0/24"), IPNetwork.Parse("192.0.2.0/24"), IPNetwork.Parse("192.88.99.0/24"),
            IPNetwork.Parse("192.168.0.0/16"), IPNetwork.Parse("198.18.0.0/15"), IPNetwork.Parse("198.51.100.0/24"),
            IPNetwork.Parse("203.0.113.0/24"), IPNetwork.Parse("224.0.0.0/4"), IPNetwork.Parse("240.0.0.0/4")
        ];

        private static readonly IPNetwork GlobalIpv6 = IPNetwork.Parse("2000::/3");
        private static readonly IPNetwork[] NonPublicIpv6 = [
            IPNetwork.Parse("2001::/23"), IPNetwork.Parse("2001:db8::/32"),
            IPNetwork.Parse("2002::/16"), IPNetwork.Parse("3fff::/20")
        ];

        private bool AllowLocal => environment.IsDevelopment() &&
            configuration.GetValue<bool>("Webhooks:AllowLocalDestinations");

        public async Task<string?> Validate(string destinationUrl, CancellationToken cancellationToken)
        {
            if (destinationUrl is { Length: > 2048 })
            {
                return "The endpoint URL must be 2,048 characters or fewer.";
            }

            Uri.TryCreate(destinationUrl, UriKind.Absolute, out var uri);
            var error = ValidateUrl(uri);
            if (error is not null || AllowLocal)
            {
                return error;
            }

            try
            {
                await ResolvePublicAddressesAsync(uri!.IdnHost, cancellationToken);
                return null;
            }
            catch (WebhookDestinationRejectedException exception)
            {
                return exception.Message;
            }
            catch (SocketException)
            {
                return "The endpoint hostname could not be resolved.";
            }
            catch (TimeoutException)
            {
                return "The endpoint hostname could not be resolved in time. Try again.";
            }
        }

        public async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
        {
            var error = ValidateUrl(context.InitialRequestMessage.RequestUri);
            if (error is not null)
            {
                throw new WebhookDestinationRejectedException(error);
            }

            var endpoint = context.DnsEndPoint;
            var addresses = AllowLocal ? null : await ResolvePublicAddressesAsync(endpoint.Host, cancellationToken);
            var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                if (addresses is null)
                {
                    await socket.ConnectAsync(endpoint, cancellationToken);
                }
                else
                {
                    // Use the checked IPs directly so the connect cannot trigger another DNS lookup.
                    await socket.ConnectAsync(addresses, endpoint.Port, cancellationToken);
                }

                return new NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }

        private string? ValidateUrl(Uri? uri)
        {
            if (uri is not { IsAbsoluteUri: true } ||
                !uri.IsWellFormedOriginalString() || string.IsNullOrEmpty(uri.Host) || uri.Port <= 0 ||
                (uri.Scheme != Uri.UriSchemeHttps && !(AllowLocal && uri.Scheme == Uri.UriSchemeHttp)))
            {
                return AllowLocal ? "Enter a valid HTTP or HTTPS URL." : "Enter a valid HTTPS URL.";
            }

            if (uri.UserInfo.Length > 0 || uri.Fragment.Length > 0)
            {
                return "Remove credentials or the fragment from the endpoint URL.";
            }

            return null;
        }

        private static async Task<IPAddress[]> ResolvePublicAddressesAsync(string host, CancellationToken cancellationToken)
        {
            if (IPAddress.TryParse(host, out var address))
            {
                return IsPublicAddress(address) ? [address] : throw new WebhookDestinationRejectedException(PublicAddressError);
            }

            if (Uri.CheckHostName(host) != UriHostNameType.Dns || host.Length > 254 || !host.TrimEnd('.').Contains('.'))
            {
                throw new WebhookDestinationRejectedException(PublicAddressError);
            }

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(3));
            try
            {
                var addresses = await Dns.GetHostAddressesAsync(host, timeout.Token);
                return addresses.Length > 0 && addresses.All(IsPublicAddress)
                    ? addresses
                    : throw new WebhookDestinationRejectedException(PublicAddressError);
            }
            catch (OperationCanceledException exception) when (!cancellationToken.IsCancellationRequested)
            {
                throw new TimeoutException("The endpoint hostname could not be resolved in time.", exception);
            }
        }

        private static bool IsPublicAddress(IPAddress address)
        {
            if (address.IsIPv4MappedToIPv6)
            {
                address = address.MapToIPv4();
            }

            return address.AddressFamily switch
            {
                AddressFamily.InterNetwork => !NonPublicIpv4.Any(network => network.Contains(address)),
                AddressFamily.InterNetworkV6 => address.ScopeId == 0 && GlobalIpv6.Contains(address) &&
                    !NonPublicIpv6.Any(network => network.Contains(address)),
                _ => false
            };
        }
    }

    internal sealed class WebhookDestinationRejectedException(string message) : Exception(message);
}
