using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Relay.Data.Models;

namespace Relay.Data
{
    public sealed class RelayDbContext(DbContextOptions<RelayDbContext> options) : DbContext(options)
    {
        public DbSet<User> Users => Set<User>();
        public DbSet<WebhookDelivery> Deliveries => Set<WebhookDelivery>();
        public DbSet<Destination> Destinations => Set<Destination>();
        public DbSet<DeliveryAttempt> DeliveryAttempts => Set<DeliveryAttempt>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            var users = modelBuilder.Entity<User>();
            users.Property(user => user.Email).UseCollation("NOCASE");
            users.HasIndex(user => user.Email).IsUnique();

            var deliveries = modelBuilder.Entity<WebhookDelivery>();
            deliveries.HasIndex(delivery => new { delivery.UserId, delivery.IdempotencyKey, delivery.DestinationId })
                .IsUnique();
            deliveries.HasIndex(delivery => new { delivery.PublishState, delivery.CreatedAt, delivery.Id });
            deliveries.Property(delivery => delivery.DeliveryRun).IsConcurrencyToken();
            deliveries.Property(delivery => delivery.Payload)
                .HasConversion(
                    payload => payload.GetRawText(),
                    json => JsonSerializer.Deserialize<JsonElement>(json, (JsonSerializerOptions?)null))
                .HasColumnType("TEXT");

            deliveries.HasOne<User>()
                .WithMany()
                .HasForeignKey(delivery => delivery.UserId);
            deliveries.HasOne<Destination>()
                .WithMany()
                .HasForeignKey(delivery => delivery.DestinationId);

            modelBuilder.Entity<Destination>()
                .HasOne<User>()
                .WithMany()
                .HasForeignKey(destination => destination.UserId);

            var attempts = modelBuilder.Entity<DeliveryAttempt>();
            attempts.HasOne<WebhookDelivery>()
                .WithMany()
                .HasForeignKey(attempt => attempt.DeliveryId);
            attempts.Property(attempt => attempt.RetryScheduledFor)
                .HasConversion(new ValueConverter<DateTime, DateTime>(
                    value => value,
                    value => DateTime.SpecifyKind(value, DateTimeKind.Utc)));
        }
    }
}
