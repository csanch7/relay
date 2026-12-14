using System.Net;
using System.Net.Sockets;

namespace Relay.Controllers.CreateDestination
{
    public sealed class DestinationUrlValidator(IHostEnvironment environment, IConfiguration configuration)
    {
        private static readonly IPNetwork[] NonPublicIpv4 = [
            IPNetwork.Parse("0.0.0.0/8"), IPNetwork.Parse("10.0.0.0/8"), IPNetwork.Parse("100.64.0.0/10"),
            IPNetwork.Parse("127.0.0.0/8"), IPNetwork.Parse("169.254.0.0/16"), IPNetwork.Parse("172.16.0.0/12"),
            IPNetwork.Parse("192.0.0.0/24"), IPNetwork.Parse("192.0.2.0/24"), IPNetwork.Parse("192.88.99.0/24"),
            IPNetwork.Parse("192.168.0.0/16"), IPNetwork.Parse("198.18.0.0/15"), IPNetwork.Parse("198.51.100.0/24"),
            IPNetwork.Parse("203.0.113.0/24"), IPNetwork.Parse("224.0.0.0/3")
        ];

        private static readonly IPNetwork GlobalIpv6 = IPNetwork.Parse("2000::/3");
        private static readonly IPNetwork[] NonPublicIpv6 = [
            IPNetwork.Parse("2001::/23"), IPNetwork.Parse("2001:db8::/32"),
            IPNetwork.Parse("2002::/16"), IPNetwork.Parse("3fff::/20")
        ];

        public async Task<string?> Validate(string destinationUrl, CancellationToken cancellationToken)
        {
            var allowLocal = environment.IsDevelopment() &&
                configuration.GetValue<bool>("Webhooks:AllowLocalDestinations");

            if (!Uri.TryCreate(destinationUrl, UriKind.Absolute, out var uri) ||
                !uri.IsWellFormedOriginalString() || string.IsNullOrEmpty(uri.Host) || uri.Port <= 0 ||
                (uri.Scheme != Uri.UriSchemeHttps && !(allowLocal && uri.Scheme == Uri.UriSchemeHttp)))
            {
                return allowLocal ? "Enter a valid HTTP or HTTPS URL." : "Enter a valid HTTPS URL.";
            }

            if (uri.UserInfo.Length > 0 || uri.Fragment.Length > 0)
            {
                return "Remove credentials or the fragment from the endpoint URL.";
            }

            if (allowLocal)
            {
                return null;
            }

            const string publicAddressError = "The endpoint must resolve to public IP addresses.";
            var host = uri.IdnHost;
            if (IPAddress.TryParse(host, out var address))
            {
                return IsPublicAddress(address) ? null : publicAddressError;
            }

            if (uri.HostNameType != UriHostNameType.Dns || host.Length > 254 || !host.TrimEnd('.').Contains('.'))
            {
                return publicAddressError;
            }

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(3));
            try
            {
                var addresses = await Dns.GetHostAddressesAsync(host, timeout.Token);
                return addresses.Length > 0 && addresses.All(IsPublicAddress) ? null : publicAddressError;
            }
            catch (SocketException)
            {
                return "The endpoint hostname could not be resolved.";
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                return "The endpoint hostname could not be resolved in time. Try again.";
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
}
