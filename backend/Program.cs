using Microsoft.EntityFrameworkCore;
using System.Reflection;
using Relay.Data;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Relay.Data.Models;
using Relay.Controllers.CreateDestination;
using Relay.Middleware;
using Amazon.SQS;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddHealthChecks();
builder.Services.AddRelayRateLimits(builder.Configuration.GetValue<bool>("RENDER"));

var dataProtection = builder.Services.AddDataProtection().SetApplicationName("Relay");
var keyDirectory = builder.Configuration["DataProtection:KeyDirectory"];
if (!string.IsNullOrEmpty(keyDirectory))
{
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}

if ((builder.Configuration["ENVIRONMENT_TYPE"] ?? "dev") == "dev")
{
    builder.Services.AddDbContext<RelayDbContext>(options =>
        options.UseSqlite(
            builder.Configuration.GetConnectionString("RelayDatabase")));
}
else
{
    var connectionString = PostgresConnectionString.FromUrl(Env.GetRequiredSetting("DATABASE_URL"));
    builder.Services.AddDbContext<RelayDbContext, PostgresRelayDbContext>(options =>
        options.UseNpgsql(connectionString));

    if (string.IsNullOrEmpty(keyDirectory))
    {
        dataProtection.PersistKeysToDbContext<PostgresRelayDbContext>();
    }
}

builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddHttpClient(WebhookDeliveryHandler.WebhookClientName)
    .ConfigurePrimaryHttpMessageHandler(services => new SocketsHttpHandler
    {
        UseCookies = false,
        UseProxy = false,
        AllowAutoRedirect = false,
        ConnectCallback = services.GetRequiredService<DestinationUrlValidator>().ConnectAsync,
        // A capped preview leaves the rest of the response unread.
        MaxResponseDrainSize = 0
    });
builder.Services.AddScoped<WebhookDeliveryHandler>();
builder.Services.AddSingleton<SecretGenerator>();
builder.Services.AddSingleton<DestinationUrlValidator>();

var logicTypes = Assembly.GetExecutingAssembly()
    .GetTypes()
    .Where(type =>
        type is { IsClass: true, IsAbstract: false } &&
        type.Name.EndsWith("Logic", StringComparison.Ordinal));

foreach (var logicType in logicTypes)
{
    builder.Services.AddScoped(logicType);
}

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.LoginPath = "/login";
        options.AccessDeniedPath = "/not-found";
        options.Cookie.HttpOnly = true;
        options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        options.Cookie.SameSite = SameSiteMode.Lax;
    });

builder.Services.AddSingleton<WebhookPublishSignal>();
switch (builder.Configuration["RELAY_QUEUE_PROVIDER"] ?? "rabbitmq")
{
    case "rabbitmq":
        builder.Services.AddSingleton<IWebhookQueuePublisher, RabbitMqWebhookPublisher>();
        builder.Services.AddHostedService<WebhookConsumerWorker>();
        builder.Services.AddHostedService<WebhookPublisherWorker>();
        break;
    case "sqs":
        var queueUrl = builder.Configuration["RELAY_SQS_QUEUE_URL"];
        if (!Uri.TryCreate(queueUrl, UriKind.Absolute, out var parsedQueueUrl) ||
            (parsedQueueUrl.Scheme != Uri.UriSchemeHttps && parsedQueueUrl.Scheme != Uri.UriSchemeHttp))
        {
            throw new InvalidOperationException("Set RELAY_SQS_QUEUE_URL to the SQS queue URL before starting Relay.");
        }

        builder.Services.AddSingleton(new SqsQueueSettings(parsedQueueUrl.AbsoluteUri));
        builder.Services.AddSingleton<IAmazonSQS>(_ => new AmazonSQSClient());
        builder.Services.AddSingleton<IWebhookQueuePublisher, SqsWebhookPublisher>();
        builder.Services.AddScoped<SqsWebhookDeliveryHandler>();
        builder.Services.AddHostedService<WebhookPublisherWorker>();
        builder.Services.AddHostedService<SqsWebhookConsumerWorker>();
        break;
    default:
        throw new InvalidOperationException("Set RELAY_QUEUE_PROVIDER to rabbitmq or sqs.");
}

var app = builder.Build();

if (app.Environment.IsDevelopment() && app.Configuration.GetValue<bool>("Database:ApplyMigrations"))
{
    await using var scope = app.Services.CreateAsyncScope();
    var database = scope.ServiceProvider.GetRequiredService<RelayDbContext>();
    await database.Database.MigrateAsync();

    if (app.Configuration.GetValue<bool>("Database:SeedDemoData"))
    {
        await DemoData.SeedAsync(
            database,
            scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>(),
            scope.ServiceProvider.GetRequiredService<IDataProtectionProvider>());
    }
}

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler();
    app.UseHsts();
    app.UseHttpsRedirection();
}

app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapHealthChecks("/healthz").AllowAnonymous();

var api = app.MapGroup("/api");
api.MapControllers();

if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists)
{
    app.UseStaticFiles();
    api.MapFallback(() => Results.NotFound());
    app.MapFallbackToFile("index.html");
}

app.Run();
