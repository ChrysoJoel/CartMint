# Proposed GitHub pull request

**CartMint 2.0 — integrate the storefront, Studio H1 and demo checkout**

Bring the catalog, administrative workflows, interactive viewer and simulated commerce into one Spring Boot deployment. Keep the gateway disabled for the portfolio. Scope inventory recycling to the explicitly configured Studio H1 and retain an order-line audit trail. Review the Flyway history and recovery plan before promotion.

## Render checklist

- [ ] Verify the target backup, restore and migration through V8 on a private clone.
- [ ] Require branch protection, approved PR and successful CI. Keep automatic deployment off.
- [ ] Set DB_URL with PostgreSQL TLS, DB_USER, DB_PASSWORD, COOKIE_SECURE=true and PAYMENT_MODE=DEMO. Accept Render PORT. Leave gateway keys unset. Supply private ADMIN_EMAIL and ADMIN_PASSWORD only for authorized bootstrap.
- [ ] Mount a persistent writable disk at MEDIA_DIR=/app/media for UID 10001 or supply CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Verify existing and new images after replacement. Model data lives in SQL.
- [ ] After explicit approval deploy the reviewed Docker revision manually. Check Flyway, /api/health, HTTPS cookies, authorization, media and the 3D hero.
- [ ] Follow DEPLOYMENT_GUIDE.md for approved catalog installation. Verify Studio SKU and initial stock before setting DEMO_STUDIO_PRODUCT_ID. Test replenishment and cancellation on staging.
- [ ] Stop on discrepancies. Follow ROLLBACK_GUIDE.md and reconcile recycled lines before reverting fulfillment code.

## Scanner review

Trivy flags Spring MVC 6.2.19 for CVE-2026-47884 and CVE-2026-47890. The store serves static React assets and JSON APIs. Source review found neither XsltView rendering nor server-sent events with view fragments. Keep both findings visible. Reassess before changing rendering or streaming. Require documented risk acceptance or a supported patched framework before public deployment. Avoid mixing Spring Framework 7 jars into Boot 3.5.

- https://spring.io/security/cve-2026-47884/
- https://spring.io/security/cve-2026-47890/
