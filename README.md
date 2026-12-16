# CartMint

A Java 21 shopping application for desk goods, stationery, and daily carry. React runs under the same origin as the Spring Boot API. MySQL stores users, catalog stock, order snapshots, and payment status.

## Run on your Mac

1. Start Docker Desktop and wait until the engine is running.
2. Unzip the project and open Terminal in the **CartMint** folder containing `compose.yaml`.
3. Run `docker compose up --build -d`.
4. Open [CartMint](http://localhost:8080). On the first run, Docker downloads the images and builds the frontend and backend. If the page is still loading, use `docker compose logs -f app` and wait for “Started CartMint”.

To stop, use `docker compose down`. To start the same build again, use `docker compose up -d`. The named MySQL volume keeps your data. To use another port, set `APP_PORT=8081` in a local `.env` file and reopen the app on port 8081.

## One-minute walkthrough

Select **Try demo** for a private customer session. Add a product, open **Bag**, and select **Create order**. Choose **Simulate failure**, then **Retry payment**. Open **Orders** to see a single paid order under the original order ID. Each new demo session creates a separate guest account. Sign out ends access to that guest account. Registered customers can sign back in to view past orders.

## Optional admin access

Copy `.env.example` to `.env`. Set `ADMIN_EMAIL` to an unused email address and `ADMIN_PASSWORD` to at least 12 characters (up to 72 UTF-8 bytes). Run `docker compose up -d`, sign in with those credentials, and open **Inventory**. Add a product or change an existing price or stock count. An edit based on an outdated product version returns a conflict. Select the refreshed product before retrying. The initial admin is provisioned once. Changing the bootstrap password does not reset an existing account.

## How checkout works

- The bag is held in browser session storage. The API accepts only product IDs and quantities, calculates the total in Java using BigDecimal, and records a snapshot of item names and prices.
- An account lock and a unique MySQL constraint on `(account_id, request_key)` serialize duplicate checkout submissions. An identical cart returns the original order. Reusing a key with a different cart returns HTTP 409.
- A pending order does not reserve units. A simulated failure records `PAYMENT_FAILED` and leaves inventory available. A retry uses the same order and snapshot prices.
- Successful payment locks the order, then locks the product rows in ascending ID order. All decrements and the transition to `PAID` share one transaction. Insufficient stock produces HTTP 409 and rolls back the entire attempt. Replaying a paid order returns the existing receipt.
- Spring Security uses session cookies, CSRF tokens, BCrypt and roles. The API derives order ownership from the authenticated account and returns 404 for another customer's order ID.

## Code map

| Location | Responsibility |
| --- | --- |
| `src/main/java/shop/cartmint/auth` | Registration, form login, security, private demos and admin bootstrap |
| `src/main/java/shop/cartmint/catalog` | JPA products, inventory validation and optimistic version checks |
| `src/main/java/shop/cartmint/orders` | Checkout, payment, history and stock locking. JdbcClient handles explicit order SQL alongside JPA in Spring's transaction. |
| `src/main/resources/db/migration` | Flyway schema and initial catalog |
| `frontend/src` | React Router screens, Axios session handling, storefront and inventory |
| `src/test/java` | JUnit, MockMvc, Mockito, and MySQL concurrency tests |
| `postman` | Importable local API walkthrough |

## Development and tests

Use JDK 21, Maven 3.9, Node 22, and MySQL 8.4. Open `pom.xml` in IntelliJ. For a local MySQL instance, create database `cartmint` and supply `DB_URL`, `DB_USER`, and `DB_PASSWORD`. Start the API using `mvn spring-boot:run`. In another terminal run `cd frontend && npm ci && npm run dev`; the Vite server proxies `/api` to port 8080. Use the Vite URL during development. Docker builds the combined site automatically.

Prefer `bash ci/backend.sh` for a disposable test database, including on Docker 29. With a compatible Testcontainers runtime, run `mvn verify` with Docker running. Testcontainers starts a dedicated MySQL 8.4 instance. To test against a disposable MySQL database instead, provide `TEST_DB_URL`, `TEST_DB_USER`, and `TEST_DB_PASSWORD`. Tests create data in that database. For manual API testing, import the Postman collection and run its requests in numbered order with cookies enabled.

## Continuous integration

[CartMint CI](.github/workflows/ci.yml) runs on pull requests into main, pushes to main and manual dispatch. A newer run of the same event on the same ref cancels an older one. Three jobs run in parallel on disposable Ubuntu runners.

| Check | Work performed | Evidence |
|---|---|---|
| Backend | Temurin 21, cached Maven dependencies, clean verify against a new MySQL 8.4 instance. Surefire runs CheckoutUnitTest, StoreIntegrationTest and MonitoringTest. | surefire XML |
| Frontend | Node 22, npm cache keyed by the frontend lockfile, npm ci, required ESLint, Vitest and React Testing Library checks, Vite production build | Step logs |
| Docker and Playwright | Validate base and CI Compose files, build the multi-stage image, check health and catalog, run Chromium desktop and mobile tests using the separately locked e2e dependencies | playwright HTML report with failure screenshots and guest-only traces |
| verify | Requires all three results to be successful, including after failures or skips | Aggregate merge check |

Guest tests allow same-origin GET requests only. Account tests run through the isolated stack with a generated one-run administrator credential, disposable accounts and a short list of local write endpoints. They exercise registration, login, simulated payments, history, customer denials and an administrator edit. Authentication traces are disabled to avoid retaining login data. Never run these tests against shared systems.

The image digests cover both Linux AMD64 and ARM64. During dependency maintenance, inspect multi-platform manifests and refresh Dockerfile pins, both MySQL references (Compose and ci/backend.sh) and the Playwright image digest in ci/stack.sh together with the matching npm version. Check both architecture entries and rerun all jobs after each update.

### Isolation and configuration

No repository secrets, deployment credentials, production URLs or user-provided database variables are needed. Actions have read-only contents permission, checkout does not persist credentials, and the final job has no permissions. Forks use pull_request. Keep fork write-token and secret sharing disabled and use GitHub-hosted runners. Review workflow changes before approving outside contributions.

- CI_STACK identifies the disposable Compose project. CI derives it from run ID and attempt. Use a fresh value matching cartmint-ci-<number>-<number> locally.
- The backend script replaces TEST_DB_URL, TEST_DB_USER and TEST_DB_PASSWORD with a temporary loopback-only database and random credentials. It ignores ordinary database overrides. The Docker job generates DB_PASSWORD and MYSQL_ROOT_PASSWORD, bypasses the local .env file and uses a separate in-memory MySQL data directory.
- The CI override removes published ports. Health checks and Playwright share the app's network namespace on an internal Docker network. The only browser target is http://127.0.0.1:8080 inside that namespace.
- SENTRY_DSN and VITE_SENTRY_DSN are empty. SENTRY_ENABLED is false and Compose sets SENTRY_TRACES_SAMPLE_RATE to zero. VITE_SENTRY_ENVIRONMENT is test. No auth token is needed. Local Sentry development settings are unchanged.

### Run equivalent checks locally

From the repository root, use Bash, JDK 21, Maven 3.9, Node 22.14 or a newer Node 22 release, OpenSSL and a local Docker engine with modern Compose supporting !reset and --wait. Docker Desktop must be able to mount the e2e folder. The first build downloads public packages and container images.

```bash
(
  set -eu
  export SENTRY_DSN='' VITE_SENTRY_DSN='' SENTRY_ENABLED=false VITE_SENTRY_ENVIRONMENT=test
  bash ci/backend.sh
  (cd frontend && npm ci && npm run lint && npm test && npm run build)
  npm --prefix e2e ci
  export CI_STACK="cartmint-ci-$(date +%s)-$$"
  echo "$CI_STACK"
  bash ci/stack.sh validate
  trap 'bash ci/stack.sh down' EXIT
  bash ci/stack.sh up
  bash ci/stack.sh health
  bash ci/stack.sh test
)
```

### Diagnose failures

1. In Actions, open the earliest failing job. The verify job summarizes results. Download the surefire or playwright artifact within seven days. Treat traces as sensitive because they may include disposable session cookies, browser state and page contents. Keep diagnostic files out of Git.
2. For Java failures, inspect the failing test case in the XML. Check Java 21, Docker connectivity and MySQL readiness. The CI script uses the suite's explicit database override to avoid Testcontainers client incompatibilities. Never set a production test URL.
3. For npm ci errors, use Node 22 and update the matching lockfile alongside any intentional dependency change. For Compose failures check the installed Compose version, disk space and image pulls. Use the exact CI_STACK from the failed local run for cleanup with bash ci/stack.sh down. Avoid printing resolved environment variables.
4. For browser failures, open e2e/playwright-report/index.html, or from e2e run npx playwright show-trace followed by the downloaded trace.zip path. Check health and seed data before changing selectors. Update the assertions if the six-product seed intentionally changes.
5. Run actionlint .github/workflows/ci.yml and bash -n on each shell script after edits. Recheck pinned action revisions when upgrading.

### Activate on GitHub

After review, add this working copy's changes to the repository, including .github, ci, e2e and the npm lockfile. Exclude .env files, generated reports and dependencies. Allow GitHub Actions and the pinned official actions. Check runner and artifact allowances before enabling CI. Run a pull request targeting main. Once the workflow is on the default branch, use [Actions → CartMint CI → Run workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) for a manual check.

After a successful run, open [Settings → Branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule). Edit the protection rule for main, enable required status checks, select the GitHub Actions check named verify from CartMint CI, and save. A branch ruleset targeting main can enforce the same check. Preserve any existing required checks. Confirm a test PR waits for all three jobs. If using a merge queue, add the merge_group trigger before enforcing the check.

## Deployment

Follow the [production checklist and rollback runbook](OPERATIONS.md) before any merge or release. CI is isolated and has no deployment job. Render can deploy independently.

Build the root Dockerfile on a host that runs containers and connect a persistent MySQL 8.4 database. Supply a JDBC `DB_URL` for the provider endpoint, `DB_USER`, `DB_PASSWORD`, and its required TLS settings. For HTTPS set `COOKIE_SECURE=true`. The app uses `PORT` if supplied, otherwise 8080. Check `GET /api/health` after startup and open the public root URL to start the demo. The local Compose configuration binds only to loopback on your Mac.

This is a single-instance portfolio demo with simulated payments. Sessions are kept in application memory, so restarting the app signs users out. Orders and stock persist in MySQL. Guest records persist and demo purchases consume real demo stock; replenish inventory through the admin screen. The shop uses six bundled product illustrations and does not collect payment credentials.


See [Sentry configuration and verification](SENTRY.md) for monitoring settings.
