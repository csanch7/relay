namespace Relay.Middleware
{
    public class Env
    {
        public static string GetRequiredSetting(string name)
        {
            var value = Environment.GetEnvironmentVariable(name);
            return string.IsNullOrWhiteSpace(value)
                ? throw new InvalidOperationException($"Set the {name} environment variable before starting Relay.")
                : value;
        }
    }
}
