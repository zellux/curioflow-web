# Background ingestion

For self-hosted Docker, the [production Compose file](../docker-compose.prod.yml) defines the Web and worker roles. Apply migrations and deploy both services on the same revision. Avoid rolling back the worker alone while newsletter jobs are queued.

## Newsletter receiving

Configure SES receipt rules and MX for the inbound domain. Use S3 for raw messages and SQS for notifications. Set a dead-letter queue for malformed notifications and retain S3 objects long enough for manual retries. [Docker deployment](docker-deployment.md) describes the runtime setup.

To change domains, add receipt rules and MX for the new domain before setting `CURIOFLOW_NEWSLETTER_INBOUND_DOMAIN`. The address migrates on the next read. Settings shows the previous address so readers can update subscriptions. Keep the old domain routed during the transition. Only the most recent previous domain is accepted.

Use **Debug → Background tasks** (`/debug?tab=tasks`) to check the scheduler and email receiver, inspect failures, and retry supported tasks.
