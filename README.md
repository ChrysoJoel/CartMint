# CartMint

CartMint is a general-purpose Java 21 store with nested categories, configurable product attributes and image galleries. React runs under the same origin as the Spring Boot API. MySQL or PostgreSQL stores users, catalog stock, order snapshots, and payment status.

## Explore the store

CartMint demonstrates a complete simulated purchase, from discovering a configurable product to tracking delivery. Browse without signing in. Try the interactive model, save a wishlist, enter a discount and download a demo invoice. Administrators manage variants, media, inventory, fulfillment, reviews, refunds and sales reports from the same application.

![Studio H1 on the local storefront](docs/home1440.png)

[Mobile preview](docs/home390.png) · [API guide](API_OVERVIEW.md) · [Release checklist](DEPLOYMENT_GUIDE.md) · [Recovery](ROLLBACK_GUIDE.md)

```mermaid
flowchart LR
  A[React and Vite] -->|Session and CSRF| B[Spring Boot and Spring Security]
  A --> C[Lazy Three.js viewer]
  B --> D[Services and JPA]
  D --> E[(MySQL or PostgreSQL)]
  F[Flyway] --> E
  B --> G[Persistent images]
  B --> H[Demo payments or Razorpay test]
```

Catalog records link categories to products and SKUs. Order lines retain purchase facts independently of later edits. Database backups include model data. Back up image storage separately. See [readiness](PRODUCTION_READINESS.md) for verification scope.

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

## Catalog management

1. Open **Inventory → Categories**. Choose a parent or Top level, then set the name, order, visibility and optional artwork. Feature a category to promote it on the home page. Archiving or disabling a category hides its entire branch. Move its products and children before deleting it.
2. Add up to 24 attributes per category. Choose text, number, date, boolean or select. Enter comma-separated choices for select fields. Units are labels. Required and filterable are independent. Definitions apply directly to products assigned to this category. Define shared fields on each relevant child. Changes that invalidate assigned products are rejected.
3. In **Products**, pick a category, enter values and upload one to twenty images. Use the arrows to reorder. Primary selection is independent of order. Replacing a primary keeps that slot primary. Removing it promotes the first remaining image. Select inventory checkboxes to move up to 200 products together. Moves preserve existing values and fail atomically on incompatible attributes or stale versions.
4. Search by category or product, browse the category cards and use the filters. Counts include descendants. Open any product for the complete gallery. Orders show the current primary photo alongside the original purchased name and price.

### Media configuration

Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET together in the server environment for persistent hosted storage. Never expose them to Vite. The signed upload and destroy calls use the cartmint folder with random IDs. Delivery is public. Partial settings prevent startup. A failed cloud write reports an error and never silently switches storage providers.

With all three unset, the JVM writes to MEDIA_DIR (default media). Compose mounts cartmint-media at /app/media for UID 10001. Preserve the volume across rebuilds. A container's temporary filesystem alone cannot guarantee persistence. Keep the original storage mounted when changing providers. Switching providers does not migrate earlier objects.

Upload JPG, PNG or WebP up to 8 MiB, 16 megapixels and 10,000 pixels per side. The server decodes and re-encodes a still JPEG up to 1,800 pixels on the long side, removing metadata and flattening transparency onto white. Uploads are staged before saving. Hourly cleanup reclaims up to 100 unreferenced files at least 24 hours old per pass, retrying failed deletions. This interval runs from upload time. Save drafts promptly.

### Database and verification

Use DB_URL, DB_USER and DB_PASSWORD. A PostgreSQL JDBC URL starts with jdbc:postgresql:// and a MySQL URL starts with jdbc:mysql://. See [migration and recovery](OPERATIONS.md) and [roadmap](CARTMINT_V2_ROADMAP.md). Only use disposable databases for tests. Both vendors support TEST_DB_URL, TEST_DB_USER and TEST_DB_PASSWORD.

For the separate catalog browser test, start an isolated local app at 127.0.0.1 port 8080 with a fresh database, local media, ADMIN_EMAIL set to ci-admin@example.invalid and a randomly generated ADMIN_PASSWORD. Export that password as CI_ADMIN_PASSWORD only in the test shell. Run the original tests before the catalog test because the latter adds records. In e2e after npm ci and installing Playwright Chromium, run the following commands with a unique CATALOG_RUN. Restart only the isolated app between invocations, retaining its database and media. The second pass creates another simulated order.

```bash
export CATALOG_RUN="$(date +%s)"
npx playwright test -c milestone.config.js --output=test-results/catalog
# Restart the isolated app, then run
VERIFY_RESTART=1 npx playwright test -c milestone.config.js --output=test-results/restart
```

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
| `src/main/resources/db` | Flyway schema, initial catalog and [V7 compatibility](COMMERCE.md#v7-compatibility-on-tidb-mysql-and-postgresql) |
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
| Backend | Temurin 21, cached Maven dependencies, clean verify against a new MySQL 8.4 instance. Surefire runs CheckoutUnitTest, StoreIntegrationTest, MediaTest and MonitoringTest. | surefire XML |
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

Build the root Dockerfile and connect a persistent PostgreSQL database or an existing verified MySQL database. Supply a JDBC `DB_URL` for the provider endpoint, `DB_USER`, `DB_PASSWORD`, and its required TLS settings. For HTTPS set `COOKIE_SECURE=true`. The app uses `PORT` if supplied, otherwise 8080. Check `GET /api/health` after startup and open the public root URL to start the demo. The local Compose configuration binds only to loopback on your Mac.

This is a single-instance portfolio demo with simulated payments. Sessions are kept in application memory, so restarting the app signs users out. Orders and stock persist in the configured database. Guest records persist and demo purchases consume real demo stock; replenish inventory through the admin screen. The shop retains the original illustrations and accepts administrator uploads. Payments are simulated.


See [Sentry configuration and verification](SENTRY.md) for monitoring settings.

## Phase 2 administration

[Admin guide, API contracts, verification and V5 rollback](PHASE2.md). Open **Inventory** after administrator sign-in or use [Overview](http://localhost:8080/#/admin). Revenue is simulated. Settings, publication and fulfillment are stored in the database. No new runtime secrets are required.

## Storefront and 3D studio

Phases 3 and 4 add an image-first storefront. Use the theme switch in the header or mobile Shop menu. Device preferences, saved products and browsing history use local browser storage. Wishlist and history are separated by signed-in identity. They do not sync across devices. Click the bag icon for the full bag or the count for a drawer. A preview action also appears after adding an item.

### Merchandising

Open Admin → Products and expand **Homepage & 3D presentation**. Choose the main product, enable the carousel, enter the eyebrow and headline, set position (lower first) and choose a gallery poster. Use short copy for the best mobile layout. Save normally. A published and visible product in an enabled category is required. With no explicit campaigns the store draws up to three products without studio settings. The default carousel rotates every 8.5 seconds unless motion is reduced. Arrow keys operate the carousel while focused.

New arrivals use descending product IDs. Best sellers rank units on paid orders, excluding cancelled and returned orders. Simulated sales count here. Trending prioritizes these products and fills remaining slots from the catalog. Without sales the storefront shows catalog picks. Recommendations use categories from local browsing history.

### Model library

Administrators can upload and preview models from Media Library or the product editor. Select an existing asset or upload a new one, set angle in degrees, scale in percent, auto-rotation and optional finish tint. Enable interactive homepage display separately. Assign another asset per variant in Configure. Otherwise it inherits the parent model. Save the product before deleting an old asset. Deletion is blocked while any SKU uses it. Posters must be in the gallery. An ordinary photograph works by itself.

The supported subset is static glTF 2.0 geometry with standard materials, one binary buffer, one connected scene and no external resources. Use GLB or JSON glTF with application/octet-stream base64 data. Limit 8 MiB. No textures, animations, compressed extensions, skinning or morph targets. Use trusted original assets and check the preview. Model URLs are public media. Never upload confidential files. V6 stores model metadata and base64 chunks in the same database for both engines. Include these tables in backups and capacity planning. No new credentials required.

The viewer loads separately from the grid and admin routes. The poster remains available while loading or on failure. Reduced motion disables automatic hero WebGL, slideshow and automatic spin. Explicit product viewing still works. Interact by dragging, pinching or using zoom, reset, rotation, fullscreen and optional color controls. Tint changes the preview only.

### Local demo and verification

For the curated Studio H1 campaign follow [installation](DEPLOYMENT_GUIDE.md#studio-h1). The store and viewer run together on port 8080. The original model and poster are in frontend/demo. Regenerate geometry from frontend with node demo/headphones.mjs after npm ci. Flyway does not install the campaign. Keep automated test fixtures separate from the review store.

### V6 recovery

Back up V5 database and matching media before upgrading. V6 adds nullable product columns, a model index, a foreign key and two tables. It does not update existing catalog rows. Verify Flyway status, old products and orders, gallery integrity and a fresh model load after restart. MySQL DDL can auto-commit. If interrupted inspect schema state before any retry. Prefer a forward fix after new writes. For a rollback restore a consistent V5 database, matching media and V5 application to an isolated target, reconcile intervening transactions, and verify before cutover. Retain V6 data and model assets. Never edit applied migration checksums.

## Checkout, commerce and discovery

See [COMMERCE.md](COMMERCE.md) for demo and test-only payment modes, coupons, address snapshots, moderation, tracking, invoices, refunds, API changes and V7 recovery. No live mode is supported.

### Studio H1 demo inventory

After installing Studio H1, verify its product ID, SKU STUDIO-DEMO-01 and positive starting stock. Set DEMO_STUDIO_PRODUCT_ID to that environment's verified ID and recreate the application with PAYMENT_MODE=DEMO. Leave the ID unset or zero to disable recycling. Never reuse this designation for merchandise.

A successful simulated payment records the deduction and an equal replenishment under the same lock and transaction. V8 marks only recycled order lines so returns and cancellations cannot add them again, even after configuration changes. Historical lines default to ordinary stock behavior. Other products still consume inventory. Back up database and images before upgrading. After a recycled sale, do not run older fulfillment code against V8 data.
