using System.Data;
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

        public override IExecutionStrategy CreateAccountExecutionStrategy()
            => new AccountExecutionStrategy(this);

        public override async Task<IDbContextTransaction> BeginAccountTransactionAsync(
            Guid userId, CancellationToken cancellationToken)
        {
            var transaction = await Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellationToken);
            try
            {
                // Lock this account until commit or rollback, before reading its quotas or deliveries.
                await Database.SqlQuery<int>(
                    $"""SELECT 1 FROM "Users" WHERE "Id" = {userId} FOR NO KEY UPDATE""")
                    .ToListAsync(cancellationToken);
                return transaction;
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }
        }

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

        private sealed class AccountExecutionStrategy(PostgresRelayDbContext db)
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
