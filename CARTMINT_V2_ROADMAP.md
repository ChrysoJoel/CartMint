# CartMint 2.0

| Phase | Scope and exit check |
| --- | --- |
| 0 — Project audit | Reconcile upstream, inventory storage and security boundaries, run baseline suites. |
| 1 — Product image management | Secure uploads, optimize, persist, reorder, replace and reclaim images. Verify gallery, bag and receipt. |
| 1.1 — Dynamic category management | Migrate legacy labels, manage nested catalogs and attributes, test discovery and restart on disposable data. |
| 2 — Advanced admin dashboard | Local implementation includes analytics, SKU variants, inventory movements, fulfillment, customers, media, settings and activity history. |
| 3 — Premium storefront redesign | Local themed storefront, campaigns, recommendations, wishlist, discovery and checkout. |
| 4 — Interactive 3D product experience | V6 studio, self-contained models, SKU controls, original demo and still-image fallbacks. |
| 5 — Backend and database optimization | Profile queries, paginate discovery, index facets, load-test catalog writes and checkout. |
| 6 — Payments and business features | Verify signed payment callbacks, refunds, tax and fulfillment in a sandbox. |
| 7 — Testing and production readiness | Rehearse restore, security, accessibility, observability and controlled rollout. |

## Audit

Local main c074c8d was clean. Upstream e8deca2 adds isolated CI, readiness and opt-in Sentry.
The Java 21 baseline passed 13 Maven tests against disposable MySQL 9.1 and 13 Vitest tests plus Vite build.
The initial pre-sync Testcontainers attempt lacked a running Docker engine.

The React hash router downloads the entire catalog. Product writes use JPA versions and row locks.
Orders use JdbcClient in the same transactions with immutable name and price snapshots.
Spring Security protects /api/admin/** and enforces session CSRF. Keep those boundaries.
The existing schema, driver and Flyway scripts only target MySQL. There is no PostgreSQL migration
history in this checkout. Verify any deployed schema separately before rollout.
Six bundled images, free-text categories and a non-root container with no media volume constrain expansion.
Keep legacy keys and labels for compatibility. Avoid changing the checkout and monitoring contracts.

## Milestone status

Phases 0, 1 and 1.1 implemented locally. MySQL and PostgreSQL tests, browser checkout,
category and product creation, gallery edits, filters and restart checks passed.
Live Cloudinary calls and production schema matching remain release checks.
No production rollout was attempted. Phase 2 was authorized and implemented on the same local branch.

## Phase 2 review

V5 extends the existing modular application. The dashboard uses simulated paid orders, SKU-level stock and versioned catalog edits. See [the operations guide](PHASE2.md) for verification and recovery. Production migration, external media verification and rollout remain separate review gates. Phase 3 and Phase 4 were subsequently authorized together.

## Phase 3 and 4 review

See README for the local demonstration, supported model subset and V6 recovery. External storage, large-catalog profiling, real-device GPU testing and production rollout remain separate checks. Phases 5 and 6 were subsequently authorized together.

## Phase 5 and 6 local review

V7 adds server-side catalog discovery, durable wishlists, addresses, discounts, moderation, shipping, invoices and demo or test payment accounting. See [commerce operations](COMMERCE.md). The shared catalog bootstrap still loads the collection. Provider sandbox verification and production-scale profiling remain open. 

## Phase 7 local release candidate

The review store now serves Studio H1 on 8080. A private restore rehearsal preceded import. Use the Phase 7 verification package for exact results and the deployment and recovery guides for the remaining release gates. No production rollout or live payments are authorized.
