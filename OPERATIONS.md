# CartMint production checklist and recovery

## Scope

Use the root Dockerfile and a persistent MySQL service. The Compose stack is for local development. The CI database is temporary. PostgreSQL requires a separately approved migration. Never run tests against a production data source. Only authorized operators should apply the steps below.

## Render configuration

| Names | Timing and purpose |
|---|---|
| DB_URL, DB_USER, DB_PASSWORD | Runtime. Use a MySQL JDBC configuration with provider-approved TLS and certificate validation. Store credentials in the service's protected environment. Confirm the privileges required for Flyway and the application. |
| COOKIE_SECURE | Runtime. Require secure cookies over HTTPS. |
| PORT | Supplied by Render. The Spring server reads it directly. |
| VITE_SENTRY_DSN, VITE_SENTRY_ENVIRONMENT | Build time. Set the frontend project DSN and production environment label to enable browser reporting. Vite makes these inputs public. Rebuild for any change. |
| SENTRY_DSN, SENTRY_ENVIRONMENT | Runtime. Set the server project DSN and production label to enable server reporting. |
| SENTRY_TRACES_SAMPLE_RATE | Runtime. Review the backend trace budget and select a conservative rate. The frontend uses a separate production rate. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Optional one-time bootstrap. Supply together only when a new administrator is explicitly authorized. This does not rotate existing credentials. |

Omitting a DSN disables the corresponding SDK. Never place tokens in Vite inputs. No Sentry authentication token is required. Keep CI, test and local MySQL bootstrap variables off Render. Confirm IP scrubbing, retention and free-tier usage before enabling monitoring.

## Release authorization

1. Verify the release SHA and successful GitHub Actions checks for that SHA. Require the aggregate verify check and a PR targeting main. A solo maintainer can require zero independent approvals. Block force pushes and deletion.
2. Confirm Render deployment behavior before merging. On Commit can release immediately. With approval, pause auto-deploys for a controlled first release. Leave PR previews off. Never assume a draft or CI job controls the production service.
3. Record the currently healthy deploy ID, commit and configuration revision in a restricted change record. Confirm its artifact is still available in Render. Keep secrets out of tickets. Confirm a recent backup, recovery point and owner. Rehearse a restore to an isolated target with restricted access. Record recovery time and data-loss limits before rollout.
4. Verify schema compatibility for both versions. Review Flyway history through the authorized database operator. This revision adds no migrations. Never rewrite applied migrations. Reject a release if the fallback build cannot read the resulting schema.
5. Confirm environment names and readiness settings. Configure the HTTP check path /api/health under separate approval. The probe selects zero rows from the migrated catalog and checks the version column. SQL execution has a two-second timeout. Pool acquisition and network delays can still exceed this. A timeout should count as unhealthy.
6. After explicit authorization, release the approved revision. Check HTTP readiness, storefront assets, catalog, auth/session behavior and guest bag. Use non-mutating production smoke checks. Exercise real writes only in an isolated environment. Monitor 5xx rates, latency, database pool errors and sanitized telemetry. Synthetic production events require separate approval.

## Rollback and recovery

- Stop rollout for sustained 5xx errors, failed readiness, unexpected schema changes, authentication or checkout regressions, sensitive telemetry or an unavailable database. Protect incoming traffic and stop further releases. Record the onset, SHA and affected functions without copying sensitive payloads.
- For an application regression, use the previously verified healthy Render artifact under rollback authorization. Confirm the effective configuration and any shared environment groups. Dashboard rollbacks can disable automatic deployments. If no retained artifact exists, rebuild the known-good commit with its reviewed configuration in isolation before approval. Do not force-push main.
- For data loss or incompatible schema changes, isolate writes, preserve the current state, and engage the database owner. Restore a backup to a separate recovery instance. Validate Flyway checksums, row counts, order totals, stock consistency and a representative restore test. Reconcile later writes. A Render service rollback does not restore database data. Require explicit approval for any cutover or data repair.
- For a privacy incident, isolate telemetry, restrict incident access and assess retention. Server changes require a restart and browser DSN removal requires a new bundle. Never paste captured data into an issue.
- Verify readiness, catalog and session behavior again. Sessions live in process memory, so users may need to sign in again. Verify order status before retrying interrupted checkouts. Confirm telemetry, record recovery results and reconcile the main branch before restoring automated deployment.

## References

[Render deployments](https://render.com/docs/deploys) · [HTTP readiness](https://render.com/docs/health-checks) · [Rollbacks](https://render.com/docs/rollbacks) · [Monitoring](SENTRY.md)
