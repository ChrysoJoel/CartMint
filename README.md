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

Run `mvn verify` with Docker running. Testcontainers starts a dedicated MySQL 8.4 instance. To test against a disposable MySQL database instead, provide `TEST_DB_URL`, `TEST_DB_USER`, and `TEST_DB_PASSWORD`. Tests create data in that database. For manual API testing, import the Postman collection and run its requests in numbered order with cookies enabled.

The GitHub Actions workflow builds the frontend, runs the Java and MySQL tests, and builds the Docker image on pushes and pull requests.

## Deployment

Build the root Dockerfile on a host that runs containers and connect a persistent MySQL 8.4 database. Supply a JDBC `DB_URL` for the provider endpoint, `DB_USER`, `DB_PASSWORD`, and its required TLS settings. For HTTPS set `COOKIE_SECURE=true`. The app uses `PORT` if supplied, otherwise 8080. Check `GET /api/health` after startup and open the public root URL to start the demo. The local Compose configuration binds only to loopback on your Mac.

This is a single-instance portfolio demo with simulated payments. Sessions are kept in application memory, so restarting the app signs users out. Orders and stock persist in MySQL. Guest records persist and demo purchases consume real demo stock; replenish inventory through the admin screen. The shop uses six bundled product illustrations and does not collect payment credentials.

