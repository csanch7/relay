using System.Data;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Relay.Data.Models;

namespace Relay.Data
{
    public class RelayDbContext : DbContext
    {
        public RelayDbContext(DbContextOptions<RelayDbContext> options) : base(options) { }

        protected RelayDbContext(DbContextOptions options) : base(options) { }

        public DbSet<User> Users => Set<User>();
        public DbSet<WebhookDelivery> Deliveries => Set<WebhookDelivery>();
        public DbSet<Destination> Destinations => Set<Destination>();
        public DbSet<DeliveryAttempt> DeliveryAttempts => Set<DeliveryAttempt>();

        public virtual IExecutionStrategy CreateAccountExecutionStrategy()
            => Database.CreateExecutionStrategy();

        public virtual Task<IDbContextTransaction> BeginAccountTransactionAsync(Guid userId, CancellationToken cancellationToken)
            => Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            var users = modelBuilder.Entity<User>();
            users.HasIndex(user => user.Email).IsUnique();
            if (Database.IsSqlite())
            {
                users.Property(user => user.Email).UseCollation("NOCASE");
            }

            var deliveries = modelBuilder.Entity<WebhookDelivery>();
            deliveries.HasIndex(delivery => new { delivery.UserId, delivery.IdempotencyKey, delivery.DestinationId })
                .IsUnique();
            deliveries.HasIndex(delivery => new { delivery.PublishState, delivery.CreatedAt, delivery.Id });
            deliveries.Property(delivery => delivery.DeliveryRun).IsConcurrencyToken();
            deliveries.Property(delivery => delivery.AttemptClaimId).IsConcurrencyToken();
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
