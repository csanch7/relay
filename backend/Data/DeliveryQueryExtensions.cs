using Relay.Data.Models;

namespace Relay.Data
{
    internal static class DeliveryQueryExtensions
    {
        public static IQueryable<WebhookDelivery> BeforeCursor(
            this IQueryable<WebhookDelivery> query, DateTime? dateCursor, Guid? cursorId)
        {
            if (dateCursor is not DateTime date) return query;

            return query.Where(delivery => delivery.CreatedAt < date ||
                (delivery.CreatedAt == date && cursorId.HasValue &&
                    delivery.Id.CompareTo(cursorId.GetValueOrDefault()) < 0));
        }
    }
}
