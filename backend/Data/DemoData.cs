using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Relay.Data.Enums;
using Relay.Data.Models;
using Relay.Middleware;

namespace Relay.Data
{
    internal static class DemoData
    {
        private static readonly (string Url, string Type, int MinutesAgo, int? DeliveredAfterSeconds, SampleAttempt[] Attempts)[] Samples =
        [
            ("https://orders.example.test/webhook", "order.created", 10, 1,
                [new("OK", 92, """{"received":true}""")]),
            ("https://billing.example.test/webhook", "invoice.paid", 6, 31,
                [new("ServiceUnavailable", 115, """{"error":"Billing service temporarily unavailable"}"""),
                 new("NoContent", 184, null)]),
            ("https://orders.example.test/webhook", "order.cancelled", 2, null,
                [new("BadRequest", 73, """{"error":"Missing required field: orderId"}""")]),
        ];

        private record SampleAttempt(string Response, double ElapsedMs, string? ResponseBody);

        public static async Task SeedAsync(
            RelayDbContext db,
            IPasswordHasher<User> passwordHasher,
            IDataProtectionProvider protectionProvider)
        {
            const string email = "demo@relay.test";
            var protector = protectionProvider.CreateProtector("Relay.DestinationSigningSecret");
            var existingUserId = await db.Users
                .Where(user => user.Email == email)
                .Select(user => (Guid?)user.Id)
                .FirstOrDefaultAsync();
            if (existingUserId is Guid demoUserId)
            {
                await BackfillAttemptsAsync(db, demoUserId, protector);
                await SeedDailyDeliveriesAsync(db, demoUserId, protector);
                return;
            }

            var secrets = new SecretGenerator();
            var now = DateTime.UtcNow;
            var today = now.Date;
            var user = new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                PasswordHash = string.Empty,
                ApiKeyHash = secrets.HashApiKey(secrets.GenerateApiKey()),
                DailyWebhookDeliveries = 0,
                MonthlyWebhookDeliveries = 0,
                DailyResetTime = today,
                MonthlyResetTime = new DateTime(today.Year, today.Month, 1, 0, 0, 0, DateTimeKind.Utc)
            };
            user.PasswordHash = passwordHasher.HashPassword(user, "RelayDemo!2026");
            db.Users.Add(user);

            foreach (var sample in Samples)
            {
                var (destination, signingSecret) = AddDestination(db, user.Id, sample.Url, sample.Type, protector);
                AddDelivery(db, destination, signingSecret, $"demo-{sample.Type}",
                    now.AddMinutes(-sample.MinutesAgo),
                    sample.DeliveredAfterSeconds.HasValue ? DeliveryStatus.Delivered : DeliveryStatus.Failed,
                    sample.DeliveredAfterSeconds, sample.Attempts);
            }

            await db.SaveChangesAsync();
            await SeedDailyDeliveriesAsync(db, user.Id, protector);
        }

        private static async Task SeedDailyDeliveriesAsync(RelayDbContext db, Guid userId, IDataProtector protector)
        {
            const int deliveriesPerStatus = 20;
            var now = DateTime.Now;
            var start = now.Date;
            var prefix = $"demo-daily-{start:yyyy-MM-dd}-";
            var existingKeys = await db.Deliveries
                .Where(delivery => delivery.UserId == userId && delivery.IdempotencyKey.StartsWith(prefix))
                .Select(delivery => delivery.IdempotencyKey)
                .ToListAsync();
            var seededKeys = existingKeys.ToHashSet();

            var statuses = new[] { DeliveryStatus.Delivered, DeliveryStatus.InProgress, DeliveryStatus.Failed };
            for (var group = 0; group < statuses.Length; group++)
            {
                var status = statuses[group];
                var sample = Samples[group];
                var keys = Enumerable.Range(0, deliveriesPerStatus)
                    .Select(index => $"{prefix}{status}-{index:D2}")
                    .ToArray();
                if (keys.All(seededKeys.Contains)) continue;

                var destination = await db.Destinations
                    .Where(destination => destination.UserId == userId && destination.ArchivedAtUtc == null
                        && destination.Url == sample.Url && destination.EventType == sample.Type)
                    .OrderBy(destination => destination.Id)
                    .FirstOrDefaultAsync();

                string signingSecret;
                if (destination is null)
                {
                    (destination, signingSecret) = AddDestination(db, userId, sample.Url, sample.Type, protector);
                }
                else
                {
                    signingSecret = protector.Unprotect(destination.EncryptedSigningSecret);
                }

                for (var i = 0; i < keys.Length; i++)
                {
                    if (seededKeys.Contains(keys[i])) continue;

                    var position = i * statuses.Length + group;
                    var createdAt = start.AddTicks((now - start).Ticks * position / (deliveriesPerStatus * statuses.Length));
                    AddDelivery(db, destination, signingSecret, keys[i], createdAt, status,
                        status == DeliveryStatus.Delivered ? sample.DeliveredAfterSeconds : null,
                        status == DeliveryStatus.InProgress ? [] : sample.Attempts);
                }
            }

            await db.SaveChangesAsync();
        }

        private static (Destination Destination, string SigningSecret) AddDestination(
            RelayDbContext db, Guid userId, string url, string type, IDataProtector protector)
        {
            var signingSecret = new SecretGenerator().GenerateSigningSecret();
            var destination = new Destination
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                Url = url,
                EventType = type,
                EncryptedSigningSecret = protector.Protect(signingSecret),
                IsActive = true,
            };
            db.Destinations.Add(destination);
            return (destination, signingSecret);
        }

        private static void AddDelivery(
            RelayDbContext db, Destination destination, string signingSecret, string idempotencyKey,
            DateTime createdAt, DeliveryStatus status, int? deliveredAfterSeconds, SampleAttempt[] attempts)
        {
            var evt = new WebhookDelivery
            {
                Id = Guid.NewGuid(),
                UserId = destination.UserId,
                IdempotencyKey = idempotencyKey,
                EventType = destination.EventType,
                Payload = JsonSerializer.SerializeToElement(new { sample = true }),
                CreatedAt = createdAt,
                DestinationId = destination.Id,
                Status = status,
                PublishState = PublishState.Published,
                TotalAttempts = attempts.Length,
                AttemptsInCurrentRun = attempts.Length,
                DeliveredAt = deliveredAfterSeconds is int seconds ? createdAt.AddSeconds(seconds) : null,
            };
            db.Deliveries.Add(evt);

            var payload = JsonSerializer.SerializeToUtf8Bytes(evt.Payload);
            var attemptedAt = createdAt;
            for (var index = 0; index < attempts.Length; index++)
            {
                var (response, elapsedMs, responseBody) = attempts[index];
                var attemptNumber = index + 1;
                var (timestamp, signature) = WebhookSignature.Create(attemptedAt, payload, signingSecret);
                DateTime? retryScheduledFor = attemptNumber < attempts.Length
                    ? NextSampleAttempt(attemptedAt, elapsedMs, attemptNumber)
                    : null;

                db.DeliveryAttempts.Add(new DeliveryAttempt
                {
                    Id = Guid.NewGuid(),
                    DeliveryId = evt.Id,
                    AttemptNumber = attemptNumber,
                    RequestTimestamp = timestamp,
                    RequestSignature = signature,
                    RetryScheduledFor = retryScheduledFor,
                    Outcome = response,
                    ResponseBodyPreview = responseBody,
                    DurationMs = elapsedMs,
                });

                attemptedAt = retryScheduledFor ?? attemptedAt;
            }
        }

        private static DateTime NextSampleAttempt(DateTime attemptedAt, double elapsedMs, int attemptNumber)
            => attemptedAt.AddMilliseconds(elapsedMs) + WebhookRetrySchedule.GetDelay(attemptNumber);

        private static async Task BackfillAttemptsAsync(RelayDbContext db, Guid userId, IDataProtector protector)
        {
            foreach (var sample in Samples)
            {
                var demoEvents = await (
                    from evt in db.Deliveries
                    join destination in db.Destinations on evt.DestinationId equals destination.Id
                    where evt.UserId == userId && destination.UserId == userId
                        && evt.EventType == sample.Type && evt.IdempotencyKey == $"demo-{sample.Type}"
                        && destination.Url == sample.Url
                    select new { evt.Id, evt.Payload, evt.CreatedAt, destination.EncryptedSigningSecret })
                    .ToListAsync();

                foreach (var evt in demoEvents)
                {
                    var attemptedAt = DateTime.SpecifyKind(evt.CreatedAt, DateTimeKind.Utc);
                    var payload = JsonSerializer.SerializeToUtf8Bytes(evt.Payload);
                    for (var index = 0; index < sample.Attempts.Length; index++)
                    {
                        var (response, elapsedMs, responseBody) = sample.Attempts[index];
                        var attemptNumber = index + 1;
                        var attempts = db.DeliveryAttempts.Where(attempt =>
                            attempt.DeliveryId == evt.Id && attempt.AttemptNumber == attemptNumber
                            && attempt.Outcome == response && attempt.DurationMs == elapsedMs);

                        if (responseBody is not null)
                        {
                            await attempts.Where(attempt => attempt.ResponseBodyPreview == null)
                                .ExecuteUpdateAsync(setters => setters.SetProperty(attempt => attempt.ResponseBodyPreview, responseBody));
                        }

                        var missingHeaders = attempts.Where(attempt => attempt.RequestTimestamp == "" && attempt.RequestSignature == "");
                        if (await missingHeaders.AnyAsync())
                        {
                            var signingSecret = protector.Unprotect(evt.EncryptedSigningSecret);
                            var (timestamp, signature) = WebhookSignature.Create(attemptedAt, payload, signingSecret);
                            await missingHeaders.ExecuteUpdateAsync(setters => setters
                                .SetProperty(attempt => attempt.RequestTimestamp, timestamp)
                                .SetProperty(attempt => attempt.RequestSignature, signature));
                        }

                        attemptedAt = NextSampleAttempt(attemptedAt, elapsedMs, attemptNumber);
                    }
                }
            }
        }
    }
}
