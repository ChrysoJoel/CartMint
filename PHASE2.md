# CartMint operations guide

## Local access

Open the store, sign in as an administrator and follow **Inventory**. The existing link opens Products. Open Overview in the sidebar or visit [Overview](http://localhost:8080/#/admin). On narrow screens use the menu button. Switch themes with the sun or moon. Command or Control + K focuses search. Choose the target area to search. Escape dismisses search or mobile navigation.

**Products and categories.** Create a parent and child under Categories. Set fields on the child and use the arrows or drag rows to reorder. Each category count is for direct parent-product assignments. Brand visibility controls the public brand label. Archived brands retain their associations. Product visibility and category status determine storefront listing. Set Featured in the corresponding editor. Settings links to these editors.

The default publication for a new product is Published for compatibility. Select Draft before saving work in progress. Enter an explicit SKU or leave blank for automatic assignment on a single product. Use a unique parent SKU before generating variants. Each options line uses an axis name followed by a colon and comma-separated values, for example:

```
Size: Small, Medium
Color: Navy, Sand
```

Generate up to 100 combinations. Assign quantities and prices individually, then choose a gallery photo for each SKU. Parent stock is zero for grouped products. Do not convert a product with existing orders into a group. Use Duplicate instead. Existing combinations keep their identity. Disable obsolete choices. The storefront sends the selected SKU row's ID using the original productId contract. Multiple options of one product can coexist in a bag. Order lines retain the name, SKU, combination, category, price and quantity. The current primary photo is shown. Internal costs are available only via the admin catalog response.

Select rows for publish, unpublish to draft, archive, feature, reassign or delete. Restore by setting Draft or Published. Deletion requires an archived product with no order references, including its variants. Reassignment preserves compatible attributes. Bulk changes are atomic for up to 200 selected rows. Use Inventory to adjust signed quantities for single products or variants. A reason is required there. Product editor corrections default to a labeled editor correction if the reason is empty. Inventory movements include sales and restocking.

**CSV.** Export filtered products for headers. Import creates single-SKU drafts, using an existing primary image key. Required columns are name, sku, description, categoryId, price, stock and imageKey. Optional columns are brandId and specs, which is a JSON object. Extra columns are ignored. Limit 200 rows and 1 MB. Each valid row commits independently. Correct only the rejected rows before retrying. Exports escape formula-like cells. Product CSV is not a gallery or variant backup. Report and inventory exports reflect the selected filters.

**Orders.** Payment is simulated. Unpaid orders can be cancelled. Successful payment confirms and decrements stock under row locks. Confirmed → Processing → Shipped → Delivered → Returned. Paid orders may also be cancelled before shipment. Cancellation after payment or return restores stock once. Payment remains Paid because no refunds are processed. Paid revenue and average paid order value use order creation dates in UTC. Paid returns and cancellations remain included. Demo orders are included, while the registered customer list excludes generated guests and administrators. Customer and catalog totals are current snapshots. New customer counts use the selected period. Registration dates for pre-V5 accounts are unknown. Only the existing account email is available for fulfillment. Print from order detail.

**Media.** Library uploads are retained until explicitly deleted. Use Choose from media library in the editor. A referenced image cannot be deleted globally. Replace a reference from its product, category, brand or settings form. Replacing an unused library image writes a new object before deleting the old one. Pre-V5 media may lack filename and size. Storage IDs and usage tracking are separate from JPEG processing. No model uploads or viewer are enabled.

## API

All paths below are relative to /api. Admin routes require ROLE_ADMIN. Write operations also require the existing session CSRF header. No bearer tokens are needed.

| Method and path | Purpose |
| --- | --- |
| GET /settings | Storefront identity, support, paging and visible brands |
| GET /products | Published visible product and enabled child SKU rows |
| GET /admin/catalog | Filtered parent page, related variants, cost map. Zero-based page, size 1–100 |
| GET /admin/products, POST /admin/products, PUT /admin/products/{id} | Inventory read and versioned parent plus child writes |
| POST /admin/batch | Version map with ADJUST, FEATURE, UNFEATURE, DRAFT, ARCHIVED, PUBLISHED or DELETE |
| POST /admin/positions | Versioned category ordering |
| POST /admin/categories, DELETE /admin/categories/{id}, POST /admin/reassign | Audited category and product assignments |
| GET and POST /admin/brands | List or save a versioned brand |
| GET /admin/stock | Filtered and sorted SKU inventory, 20 rows per page |
| GET /admin/orders, GET and POST /admin/orders/{id} | Order search, lines and timeline, expected and next fulfillment states |
| GET /admin/customers | Search and buyer filter, 20 rows per page |
| GET /admin/reports | Inclusive from and to ISO dates, up to five years |
| GET /admin/activity | Search and movement filter, 50 rows per page |
| POST /admin/media, POST /admin/library | Temporary or retained validated image |
| GET /admin/media, DELETE /admin/media/{id} | Usage, metadata and removal guard |
| PUT /admin/settings | Versioned public preferences only |
| POST /orders, GET /orders and /orders/{id}, POST /orders/{id}/payments | Existing ownership and replay rules with SKU snapshots and separate fulfillment |

## Migration and recovery

Flyway V5 is shared by MySQL and PostgreSQL. It adds brands, preferences, activity, product parent and SKU columns, media metadata, nullable registration dates and fulfillment fields. Existing products get CM- plus their numeric ID. Existing paid orders become Confirmed. Historical order category labels and SKUs are backfilled from the migration-time product. No past registration dates or administrator actions are fabricated.

Before rollout freeze writes and capture a consistent V4 database and matching media backup. Check counts, IDs, stock and Flyway checksums on an isolated restore. V5 backfills rows and builds indexes. Plan for write locks and MySQL DDL auto-commit. Confirm no orphaned product, order or category references, then test old login, receipts, media and checkout. The old server cannot safely handle SKU child rows or lifecycle states. Do not just switch binaries. Before new writes restore the V4 database and media to separate recovery targets and validate the V4 artifact. After new writes retain a V5 snapshot, prefer a forward fix and reconcile orders, inventory, registrations and media before a separately approved cutover. Never edit Flyway history or drop live data.

## Verification

Use Java 21 and Node 22.14 or newer Node 22. Run bash ci/backend.sh against the isolated MySQL container. For PostgreSQL run mvn test with TEST_DB_URL, TEST_DB_USER and TEST_DB_PASSWORD for an empty disposable database. In frontend run npm ci, npm run lint, npm test, npm run build and npm audit. The original CI browser suite requires a fresh six-product catalog.

The separate Phase 2 suite writes real local rows and simulated orders. Run only on a disposable loopback Compose project with APP_PORT=8091 and ADMIN_EMAIL=ci-admin@example.invalid. Generate unique local passwords. Set CI_ADMIN_PASSWORD in the local browser test shell to that project's generated admin password. From e2e run npm ci, install Chromium via Playwright, then npx playwright test -c phase2.config.js. No production credentials or external accounts are needed. Keep traces off for authenticated tests.
