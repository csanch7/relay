# Relay environments

Relay has two deployment environments. Local development uses SQLite and RabbitMQ by default. The public launch app runs on Render with Neon PostgreSQL and AWS SQS.

## Environment overview

| Component | Local development | Production (launch app) |
| --- | --- | --- |
| Application host | Docker Compose | Render |
| Database | SQLite | Neon PostgreSQL |
| Queue | RabbitMQ | AWS SQS |
| `ENVIRONMENT_TYPE` | `dev` | `prod` |
| ASP.NET Core environment | `Development` | `Production` |
| Schema migrations | Applied at startup by Compose | Applied before deployment |
| Data Protection keys | Persistent local Docker volume | Neon `DataProtectionKeys` table by default |
| Webhook destinations | Public HTTPS, with an optional local development override | Public HTTPS only |

The database, queue provider and ASP.NET Core environment are configured independently. `ENVIRONMENT_TYPE` selects the database provider. `RELAY_QUEUE_PROVIDER` selects the queue provider, defaulting to `rabbitmq`. `ASPNETCORE_ENVIRONMENT` controls development-only behavior such as automatic migrations and the local destination override.

## Local development

Use [Docker Compose](compose.yaml) and the settings in [.env.example](.env.example) to run Relay at `http://localhost:8081`. SQLite and RabbitMQ data are persisted in Docker volumes.

To develop against PostgreSQL, use a separate Neon development branch or another disposable PostgreSQL database. Set `ENVIRONMENT_TYPE=prod` and `DATABASE_URL` in the local `.env` file. Compose can continue using RabbitMQ with PostgreSQL. Use a direct database connection for startup migrations.

See the [README](README.md#run-locally-with-docker) for setup commands.

## Production

The [Render Blueprint](render.yaml) configures the launch app with `ENVIRONMENT_TYPE=prod` and `RELAY_QUEUE_PROVIDER=sqs`.

Render needs the production `DATABASE_URL`, `RELAY_SQS_QUEUE_URL`, `AWS_REGION` and queue-scoped AWS credentials. Store the actual credentials in Render's environment settings.

Apply PostgreSQL migrations before deployment using `PostgresRelayDbContext` and a direct database connection. Existing deployments must retain access to their Data Protection keys so stored signing secrets remain decryptable.

Render checks `/healthz`, which confirms the application responds to HTTP requests. Database and queue connectivity require separate verification.

See the [Neon setup](README.md#use-neon-postgresql) and [SQS configuration](README.md#configure-the-sqs-client-on-render) instructions for details.

## Automated testing and production parity

The Playwright backend and browser suites use temporary SQLite databases and a local SQS stub by default. GitHub Actions also provides a disposable PostgreSQL database for the concurrent idempotency regression test, then builds the Docker image. Tests are isolated from the launch database and queue.

SQLite and PostgreSQL use different transaction and locking behavior. To run the PostgreSQL concurrency test locally, set `RELAY_TEST_POSTGRES_URL` to an isolated PostgreSQL test database and run `npm --prefix frontend test -- --project=backend --grep 'PostgreSQL idempotency'`. Changes to the delivery pipeline also need PostgreSQL verification of delivery state transitions and migrations.

Use an isolated PostgreSQL database and test queue for integration and load testing. Before public launch, verify the deployed application's complete registration, destination creation, signed delivery, retry and replay workflow with controlled test data.
