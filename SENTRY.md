# CartMint monitoring and verification

16 December 2026 · local integration only

React 18.3.1 and Vite 6.4.1 use @sentry/react 11.27.0. Java 21 and Spring Boot 3.5.7 use sentry-spring-boot-starter-jakarta 8.68.0. No paid functionality, billing changes, deployment, remote Git writes or production database access. Sentry returned isFree=true. Sampling reduces volume but cannot guarantee monthly quota availability. Check usage before expanding traffic.

## Configuration

Use a private root .env for Compose and frontend/.env.development.local for Vite. Both are ignored by Git. For a fresh copy, copy .env.example to .env and fill the following values from each Sentry project's Settings → Client Keys (DSN). Keep the existing database and administrator settings described in README.md separate.

| Variable | Development | Production |
|---|---|---|
| VITE_SENTRY_DSN | cartmint-frontend public DSN | Same project's public DSN at build time |
| VITE_SENTRY_ENVIRONMENT | development | production at build time |
| SENTRY_DSN | cartmint-server DSN | Server DSN at runtime |
| SENTRY_ENVIRONMENT | development | production at runtime |
| SENTRY_TRACES_SAMPLE_RATE | 0.05 | 0.01, also the server fallback |

Compose uses the root .env. Set both environment labels explicitly and rebuild the browser whenever VITE_ values change. For standalone Vite, put only the two VITE_ entries in frontend/.env.development.local or export them in the build shell. For standalone Java export the three server variables in the runtime shell. Spring does not automatically read .env. Blank DSNs disable the corresponding integration. No authentication token is required. VITE_ variables are visible to browsers. Never put passwords or tokens there.

Browser sampling is 5% in development and 1% otherwise. Server sampling covers GET /api/products and GET /api/health only. Both keep aggregate timing without child spans. Errors are independent of trace sampling. Only exceptions are forwarded, with their text replaced by [redacted]. Default PII collection, request payloads, breadcrumbs, replay and log export are off. No account identifiers are intentionally attached. Both projects have server-side IP scrubbing enabled.

## Regression checks

Run `npm test` in frontend and `bash ci/backend.sh` at the repository root. Tests exercise the frontend hooks without a transport, Java callbacks and Spring configuration binding. Unexpected network and server errors create a fresh, sanitized exception without the Axios request object. Expected client errors and cancellations are ignored. The server explicitly disables host-name attachment, PII, breadcrumbs and log forwarding. Keep project IP scrubbing enabled and review approximate geography under the applicable privacy requirements.

For offline analysis run `npm run build:diagnostics` in frontend with the same build inputs as the release. Hidden source maps go to the ignored private-maps directory. Compare the generated JavaScript checksum to the actual release before using any map. Never serve, commit or attach maps to public CI artifacts. No upload step is configured. A production symbolication workflow would need separate authorization.

## Original development verification

| Check | Result |
|---|---|
| Clean npm ci and Vite production builds | Passed with monitoring disabled and with production variables set in a separate build |
| Maven clean verify, Java 21 | 7 passed, 0 failed, 0 errors, 0 skipped. Executable JAR built |
| Compose | Configuration validated. No Compose deployment |
| Browser smoke test | Local catalog loaded, lamp search matched Arc Desk Lamp, bag subtotal ₹2,499, removal returned empty bag |
| Frontend test | Error: [redacted] · verifyCartMintFrontend · /src/main.jsx line 237 in temporary copy |
| Server test | IllegalStateException: [redacted] · verifyCartMintServer · Verification.java line 6 in temporary copy |
| Sentry performance | Confirmed CartMint storefront and GET /api/products spans. Temporary verification copy sampled at 100% only during local checks |
| Isolation | Disposable MySQL 8.4 backed by tmpfs removed. Local servers stopped. Original ZIP SHA-256 unchanged |

Both issues are development events. The initial browser event retained its source IP before project IP scrubbing was enabled. Scrubbing is not retroactive. Fresh events had no stored IP, email, username, user ID or request entry. Sentry still derived approximate geography. The original issue history remains available. No production telemetry was tested.

Local frames showed readable function names and line numbers without inline source. No source maps or source code were uploaded. Before production, consider a private CI source-map upload for minified JavaScript with a dedicated secret outside Git. Java bytecode retained line numbers. The frontend has no existing automated unit-test script, so browser checks supplemented the builds.

To repeat builds, run npm ci and npm run build in frontend, then mvn clean verify at the project root with Java 21 and Docker available. The tests start disposable MySQL unless TEST_DB_URL is supplied. Only use an isolated disposable database for TEST_DB_URL, TEST_DB_USER and TEST_DB_PASSWORD. No verification endpoint or browser trigger is included.
