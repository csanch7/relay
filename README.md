# Relay

Relay accepts events over HTTP and delivers signed webhooks to destinations subscribed to each event type. The dashboard shows delivery attempts and lets you replay failed deliveries.

## Run locally with Docker

Install Docker with Compose, then run these commands from the repository root.

```sh
test -f .env || cp .env.example .env
```

For a fresh setup, replace the RabbitMQ password placeholder in `.env` with a URL-safe local password. The broker URI in the example uses the same username and password. Keep `.env` out of Git.

```sh
docker compose up --build -d
```

Open [http://localhost:8081](http://localhost:8081). Compose runs the Relay app and RabbitMQ, with SQLite data and RabbitMQ data stored in Docker volumes.

## Send an example event

1. Register in Relay and save the API key shown after registration.
2. In **Destinations**, add a publicly reachable HTTPS webhook URL you control and set its event type to `order.created`.
3. Set `RELAY_API_KEY` in your shell to your API key, then send the event.

```sh
curl -i --request POST 'http://localhost:8081/api/events' \
  --header "Authorization: Bearer ${RELAY_API_KEY}" \
  --header 'Content-Type: application/json' \
  --header 'Idempotency-Key: order-123-created' \
  --data '{"type":"order.created","data":{"orderId":"123"}}'
```

`202 Accepted` means Relay accepted the event for processing. Check **Deliveries** for the webhook result. Reuse the same idempotency key if you retry the same event, and use a new key for a new event.

Stop the local stack with `docker compose down`. The Docker volumes retain the local data.
