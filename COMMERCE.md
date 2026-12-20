# CartMint commerce guide

## Local modes

DEMO is the default. Existing orders retain DEMO on upgrade. Do not use production data or live keys for these exercises. Keep the local Compose environment file private. No additional service is required for demo.

For a separate disposable test stack set PAYMENT_MODE to RAZORPAY_TEST and supply RAZORPAY_KEY_ID (rzp_test_ prefix), RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. The backend refuses other modes and live key IDs. Recreate only the disposable application after configuration. Configure automatic test capture and subscribe to payment.captured and payment.failed at POST /api/razorpay/webhook on an approved HTTPS test endpoint. Localhost cannot receive remote notifications by itself. Never expose the review environment to the internet. The browser receives the public test key only when opening Checkout. No gateway credentials were used for verification.

The integration uses Razorpay Standard Checkout and Spring RestClient for the Orders, Payments and Refunds REST APIs. See [Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/). Verify capture configuration, provider signatures, raw-body event delivery, interrupted checkout and refund retry semantics in a provider test account before any release.

## Operation

A signed-in buyer can save Indian addresses from Profile or the bag. A selected address is snapshotted on checkout. Legacy and demo orders allow no address. Test checkout requires an address and a payable amount of at least INR 1. Discounts use server-side SKU prices and two-decimal rounding. Coupons use exact category IDs or product IDs, including the variant parent. Dates are inclusive database dates. Zero cap means unlimited. Coupon edits use the same code. Redemptions count paid orders and active gateway holds. Paid cancellations do not automatically refund or free a redemption.

A checkout key is scoped to the customer and cart selection. DEMO deducts inventory once on successful payment. The test gateway locks the order and decrements saleable stock when starting checkout, bumps SKU versions and holds stock for 15 minutes. Retry reuses the provider order. The expiry task checks every minute. A callback or signed event must match a fetched captured payment, amount, INR currency and stored provider order. Signed raw event bodies are deduplicated by signature. Check payment status requests provider reconciliation after an interrupted browser session. Closing Checkout leaves the order unpaid and the hold expires. Late captures without stock are assigned REVIEW for manual refund handling. No further stock is deducted. Do not ship these orders.

Admin Orders supports tracking details, invoices and refunds. Record an amount once. Demo refunds settle immediately. For test refunds, click Submit or reconcile test refunds to submit pending requests or check their provider status. Retry the existing request after a timeout. Do not create a new request. Reconcile uncertain results directly against test provider records before retrying. Only processed refunds affect net sales. Restocking is controlled by paid cancellation or return transitions, never by a refund alone. Dashboard sales recognize refunds against the order creation period. Product and category leaderboards show gross merchandise amounts. No tax registration or real payment is represented.

One review per account and parent product is allowed after paid purchase. Saving again replaces the review and sends it for moderation. Cancelled and returned purchases do not qualify for a new submission. Wishlist merges are additive and deduplicated on login. Other tabs reconcile on focus. Recent browsing stays local.

## API changes

Paths below are relative to /api. Browser writes retain session CSRF. Admin endpoints require the administrator role.

- GET /discover accepts page, size, q, category, brand, min, max, stock, attr.FIELD and sort. It returns ordered parent IDs and total. The UI still fetches the product collection for its shared cart, recommendations and detail lookup.
- GET and PUT /wishlist, DELETE /wishlist/{id}. GET and POST /addresses, DELETE /addresses/{id}.
- GET /ratings/{id}, PUT and DELETE /reviews/{id}, GET /admin/reviews, PUT /admin/reviews/{product}/{user}.
- GET and POST /admin/coupons, POST /quote. POST /orders additionally accepts coupon and addressId.
- GET /orders/{id}/business and /orders/{id}/invoice. POST /orders/{id}/gateway, /verify and /reconcile under the same order. POST /razorpay/webhook is the only CSRF exception and requires an authentic signature.
- PUT /admin/orders/{id}/shipping, POST /admin/orders/{id}/refund and /admin/orders/{id}/refunds/sync. GET /admin/reports includes payment-mode breakdown.

## Migration and recovery

V7__commerce.sql adds wishes, addresses, reviews, coupons, payment_events and refunds. Order snapshots, payment references, discount, refunded amount and expiry fields are additive. Existing values default to demo and zero adjustments. The migration preserves order and SKU IDs. Back up V6 database and matching media before applying V7. Check schema history, old order totals, gallery integrity and stock. MySQL DDL may auto-commit. Do not rerun partially applied statements blindly. Before rollback stop new writes and reconcile provider captures and outstanding reservations. Restore a matching V6 application, database and media copy to an isolated target. Preserve V7 records and reconcile new writes before any cutover. Prefer a forward fix after transactions have occurred.

## V7 compatibility on TiDB, MySQL and PostgreSQL

Use the Spring Boot application for migration and validation. The vendor V1 and shared V2–V6 and V8 locations are supplemented by exactly one V7 location in CommerceMigration. Never scan the entire db directory or use only the shared directory with the Flyway CLI.

- A successful V7 history row with checksum 1976977207 selects the byte-identical SQL in db/v7-legacy. Existing V7 databases apply only V8. Existing V8 databases validate without replay.
- Fresh installations and upgrades through V6 select db/v7-portable, checksum -1528393408. It adds provider_order and payment_ref before creating their unique indexes. The same script validates on subsequent starts.
- The selector reads the default flyway_schema_history in the connection's current schema. It never writes history. Keep validation enabled. An unexpected checksum or failed migration requires investigation.

Before upgrading, back up the database and matching media and rehearse on a private copy. If an earlier V7 attempt stopped partway, stop writes and compare schema, constraints and Flyway history to the backup. Recover into a separate clean target from the last consistent snapshot and reconcile intervening writes. Do not repair history or rerun partially committed DDL blindly. Older application images cannot validate the portable checksum. Use a matching application and database when rolling back.

### Reproduce the matrix

Use an isolated disposable database server on loopback with database creation privileges. Set MIGRATION_ENGINE to mysql, postgresql or tidb, MIGRATION_PORT to its local port and MIGRATION_USER and MIGRATION_PASSWORD privately. Run `mvn -Dtest=MigrationCompatibilityIT test` once per engine. Each invocation creates four unique fixture databases on the disposable server. Dispose of that server afterwards. The checksum rejection control changes only a newly created test fixture. The V7/V8 fixtures use the original SQL on MySQL and PostgreSQL and the split-index SQL on TiDB, where original V7 cannot execute.
