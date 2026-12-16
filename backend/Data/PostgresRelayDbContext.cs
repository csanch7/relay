using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Relay.Data.Models;

namespace Relay.Data
{
    public sealed class PostgresRelayDbContext(DbContextOptions<PostgresRelayDbContext> options)
        : RelayDbContext(options), IDataProtectionKeyContext
    {
        public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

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
    }
}
