using Microsoft.AspNetCore.WebUtilities;
using Npgsql;

namespace Relay.Data
{
    internal static class PostgresConnectionString
    {
        public static string FromUrl(string value)
        {
            if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) ||
                uri.Scheme is not ("postgres" or "postgresql") ||
                string.IsNullOrEmpty(uri.Host) || uri.AbsolutePath.Length <= 1)
            {
                throw new InvalidOperationException("Set DATABASE_URL to a PostgreSQL connection URL.");
            }

            var credentials = uri.UserInfo.Split(':', 2);
            if (credentials.Length != 2 || string.IsNullOrEmpty(credentials[0]))
            {
                throw new InvalidOperationException("Include the PostgreSQL username and password in DATABASE_URL.");
            }

            var connection = new NpgsqlConnectionStringBuilder
            {
                Host = uri.Host,
                Port = uri.IsDefaultPort ? 5432 : uri.Port,
                Database = Uri.UnescapeDataString(uri.AbsolutePath[1..]),
                Username = Uri.UnescapeDataString(credentials[0]),
                Password = Uri.UnescapeDataString(credentials[1]),
                SslMode = SslMode.VerifyFull
            };

            var parameters = QueryHelpers.ParseQuery(uri.Query);
            if (parameters.TryGetValue("sslmode", out var sslMode))
            {
                connection["SSL Mode"] = sslMode.ToString().Replace("-", "");
            }

            if (parameters.TryGetValue("channel_binding", out var channelBinding))
            {
                connection["Channel Binding"] = channelBinding.ToString();
            }

            return connection.ConnectionString;
        }
    }
}
