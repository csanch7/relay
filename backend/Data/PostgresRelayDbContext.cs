using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Npgsql;
using Relay.Data.Models;

namespace Relay.Data
{
    public sealed class PostgresRelayDbContext(DbContextOptions<PostgresRelayDbContext> options)
        : RelayDbContext(options), IDataProtectionKeyContext
    {
        public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

        public override IExecutionStrategy CreateEventSubmissionExecutionStrategy()
            => new EventSubmissionExecutionStrategy(this);

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            modelBuilder.HasPostgresExtension("citext");
            modelBuilder.Entity<User>().Property(user => user.Email).HasColumnType("citext");

            var utcTimestamp = new ValueConverter<DateTime, DateTime>(
                value => value.ToUniversalTime(), value => value);
            var deliveries = modelBuilder.Entity<WebhookDelivery>();
            deliveries.Property(delivery => delivery.CreatedAt).HasConversion(utcTimestamp);
            deliveries.Property(delivery => delivery.DeliveredAt).HasConversion(utcTimestamp);
        }

        private sealed class EventSubmissionExecutionStrategy(PostgresRelayDbContext db)
            : ExecutionStrategy(db, maxRetryCount: 5, maxRetryDelay: TimeSpan.FromSeconds(1))
        {
            protected override bool ShouldRetryOn(Exception exception)
            {
                return exception.GetBaseException() is
                    PostgresException { SqlState: PostgresErrorCodes.SerializationFailure or PostgresErrorCodes.DeadlockDetected } or
                    PostgresException { SqlState: PostgresErrorCodes.UniqueViolation,
                        ConstraintName: "IX_Deliveries_UserId_IdempotencyKey_DestinationId" };
            }
        }
    }
}
