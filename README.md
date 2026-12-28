# Relay

Relay accepts events over HTTP and delivers signed webhooks to destinations subscribed to each event type. The dashboard shows delivery attempts and lets you replay failed deliveries.

See [Relay environments](ENVIRONMENTS.md) for the local, production and automated testing configurations.

## Run locally with Docker

Install Docker with Compose, then run these commands from the repository root.

```sh
test -f .env || cp .env.example .env
```

For a fresh setup, replace the RabbitMQ password placeholder in `.env` with a URL-safe local password. The broker URI in the example uses the same username and password. Keep `.env` out of Git.

```sh
docker compose up --build -d
```

Open [http://localhost:8081](http://localhost:8081). By default, Compose runs Relay with SQLite and stores SQLite and RabbitMQ data in Docker volumes.

## Use Neon PostgreSQL

In the Neon Console, open **Connect** for your Relay branch and database. For Compose, turn off **Connection pooling** because Relay applies EF Core migrations on startup. Set `ENVIRONMENT_TYPE=prod` in your local `.env` and set `DATABASE_URL` to the copied `postgresql://` URL in single quotes. Run `docker compose up --build -d` to start Relay with PostgreSQL. The migration creates the PostgreSQL schema. Existing SQLite records stay in the SQLite volume. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling)

For a production deployment, set `ENVIRONMENT_TYPE=prod` and `DATABASE_URL` in the process environment. Before starting Relay, run `dotnet ef database update --project backend --context PostgresRelayDbContext` with a direct connection URL and a role that can create the schema. You can use a pooled URL for the running app.

PostgreSQL deployments store the ASP.NET Data Protection key ring in the `DataProtectionKeys` table by default. On a new Render service, leave `DataProtection__KeyDirectory` unset to use Neon for the key ring. If an existing deployment already stores keys in a directory, keep using that directory until its keys have been migrated so saved webhook signing secrets remain decryptable.

## Configure the SQS client on Render

Set `RELAY_QUEUE_PROVIDER=sqs`, `RELAY_SQS_QUEUE_URL` to the main queue URL, and `AWS_REGION` to the queue's AWS region. Supply `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` through Render's environment settings for an IAM identity scoped to the queue. The SDK reads those credentials at runtime.

Queue selection is independent of `ENVIRONMENT_TYPE`. Local Compose defaults to RabbitMQ. In SQS mode, Relay publishes pending deliveries to SQS and polls the queue to deliver webhooks. Grant the IAM identity `sqs:SendMessage`, `sqs:ReceiveMessage`, `sqs:DeleteMessage`, and `sqs:ChangeMessageVisibility` on the main queue.

Set **Receive message wait time** (`ReceiveMessageWaitTimeSeconds`) to **20 seconds** on the delivery queue. Relay uses the queue's long-poll setting and starts another receive when an empty poll returns.

## Tests and deployment

Run the Playwright tests locally from the repository root:

```sh
dotnet build Relay.slnx --configuration Release
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend test
```

The backend tests cover webhook signatures, retry exhaustion, replay, database errors, idempotency, account isolation, and routing to active destinations. The Chromium tests cover sign-up, sign-in, destination validation and management, delivery history, replay, and API key rotation. By default, both suites use temporary SQLite databases and a local SQS stub. A PostgreSQL concurrency regression test runs when `RELAY_TEST_POSTGRES_URL` points to an isolated test database, which GitHub Actions provisions automatically. No AWS or Neon production credentials are needed. Run either suite with `npm --prefix frontend test -- --project=backend` or `npm --prefix frontend test -- --project=frontend`.

GitHub Actions runs the tests and builds the frontend and Docker image on pull requests and pushes to `main`. After applying any pending Neon migrations, connect this GitHub repository to Render as a Blueprint. The Blueprint specifies an Ohio web service on the paid 0.5 CPU, 512 MB plan, prompts for the Neon and AWS settings, and enables **After CI Checks Pass** for subsequent deploys. [Render Blueprints](https://render.com/docs/blueprint-spec) · [Render deploy settings](https://render.com/docs/deploys#configuring-auto-deploys)

The Blueprint uses `/healthz` for its HTTP health check. The endpoint checks that Relay can respond without querying Neon or SQS. For a service configured manually, set `/healthz` under **Settings → Health Checks** after deploying the endpoint. [Render health checks](https://render.com/docs/health-checks)

## Rate limits

Relay limits registration and login attempts by IP, applies an account cooldown after repeated failed logins, and limits event submission, replay, and API key rotation by account. A rate-limited request returns `429 Too Many Requests` with `Retry-After` in seconds. Limits are held in memory per running instance and reset on restart.

Each account can save five unarchived destinations, create 200 deliveries per UTC day and 5,000 per UTC calendar month, and have up to 100 pending deliveries. A new event consumes one delivery per matching destination, and an accepted manual replay consumes one delivery. Automatic retries and matching idempotent submissions do not consume additional delivery quota. Quota failures return `429 Too Many Requests` with an explanation.

## Benchmark the queues

Run the benchmark with Node.js 24, the .NET 10 SDK, Docker, and AWS CLI v2. Use AWS credentials that can create and delete a temporary SQS queue and send, receive, delete, and change visibility on its messages.

```sh
AWS_PROFILE=relay-sqs AWS_REGION=us-east-2 node scripts/benchmark-queues.mjs
```

The script runs the same Release build against real SQS with 20-second long polling and a local RabbitMQ container. It uses disposable PostgreSQL databases, a local webhook receiver, and Relay's normal rate limits and quotas. It measures 15 idle pickups, three 48-event bursts across four accounts, and three pairs of requests where one webhook takes 12 seconds to respond. Pickup is measured from the start of the HTTP submission to receipt of the webhook body. Burst drain time starts when the script begins submitting the burst. The JSON report includes `429` and duplicate webhook counts. SQS results include the network trip to AWS.

For a 3,000-delivery benchmark, run `node scripts/benchmark-queues.mjs --rabbitmq-3000` for RabbitMQ or `AWS_PROFILE=relay-sqs AWS_REGION=us-east-2 node scripts/benchmark-queues.mjs --sqs-3000` for SQS. Both modes use 15 accounts with one destination each. They run 20 waves of 150 submissions with all 15 accounts submitting in parallel, each scheduling 10 submissions 75 ms apart, and about 10 seconds between wave starts. They keep listening for duplicate receipts for 10 seconds after the last delivery. The RabbitMQ mode runs entirely locally and requires no AWS CLI or credentials.

## Delivery retention

The production Neon Function `deliveryretention` runs at 03:00 UTC daily. It deletes delivered or failed deliveries created more than seven days before the scheduled run. If any delivery for the same account and idempotency key is still in progress, the function keeps the entire group. Delivery attempts are deleted with their parent deliveries.

Idempotency keys remain valid for at least seven days. Once cleanup removes the last delivery for a key, submitting that key again can create new deliveries.

The function source is in [neon/delivery-retention](neon/delivery-retention/). To update it, install dependencies with `npm ci --prefix neon/delivery-retention`, then run `neon functions deploy deliveryretention --src ./neon/delivery-retention --project-id "$NEON_PROJECT_ID" --branch "$NEON_BRANCH_ID"`. The `delivery-retention-nightly` trigger uses `0 3 * * *` and calls `/`. Check its status and next run in the Neon Console under **Functions → Manage Triggers**.

## Send an example event

Relay delivers to public HTTPS endpoints. It checks resolved addresses when opening each outbound connection and records redirect responses as failed attempts. Development can explicitly allow local destinations with `Webhooks__AllowLocalDestinations=true`.

Event types must contain at least two dot-separated, nonempty segments, with lowercase letters, numbers, underscores or hyphens, and be at most 128 characters. The same format is required when adding a destination and submitting an event.

Destination URLs can be up to 2,048 characters. Event data must be a JSON object of at most 64 KiB in submitted and serialized form, within a 256 KiB request body. An `Idempotency-Key` must be 1–128 characters with no whitespace or control characters.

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

If no active destination matches a new event's type, Relay returns `422 Unprocessable Content`. Configure a matching destination and retry with the same idempotency key.

Stop the local stack with `docker compose down`. The Docker volumes retain the local data.
