using Microsoft.EntityFrameworkCore;
using System.Reflection;
using Relay.Data;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Relay.Data.Models;
using Relay.Controllers.CreateDestination;
using Relay.Middleware;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddProblemDetails();

var dataProtection = builder.Services.AddDataProtection().SetApplicationName("Relay");
if (builder.Configuration["DataProtection:KeyDirectory"] is { Length: > 0 } keyDirectory)
{
    dataProtection.PersistKeysToFileSystem(new DirectoryInfo(keyDirectory));
}

builder.Services.AddDbContext<RelayDbContext>(options =>
    options.UseSqlite(
        builder.Configuration.GetConnectionString("RelayDatabase")));
builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
builder.Services.AddHttpClient(WebhookDeliveryHandler.WebhookClientName)
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        UseCookies = false,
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

builder.Services.AddHostedService<WebhookConsumerWorker>();
builder.Services.AddSingleton<WebhookPublishSignal>();
builder.Services.AddHostedService<WebhookPublisherWorker>();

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

var api = app.MapGroup("/api");
api.MapControllers();

if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists)
{
    app.UseStaticFiles();
    api.MapFallback(() => Results.NotFound());
    app.MapFallbackToFile("index.html");
}

app.Run();
