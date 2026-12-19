# Controlled demo deployment

These are instructions for a separately approved release. Keep automatic deployment off.

1. Freeze writes. Record the running image, settings and Flyway history. Follow [recovery](ROLLBACK_GUIDE.md) and verify a private restore.
2. Configure the Render Docker service from the root Dockerfile. Use the assigned PORT, a TLS PostgreSQL JDBC DB_URL, DB_USER, DB_PASSWORD, COOKIE_SECURE=true and PAYMENT_MODE=DEMO. Use environment overrides with the standard Spring configuration. Leave gateway keys unset. Protect admin bootstrap credentials. Sentry is optional. Verify privacy settings before enabling it.
3. Configure all three Cloudinary variables or mount durable storage at MEDIA_DIR (/app/media by default in Docker). Preserve old media paths. Verify an upload across container replacement. Models persist in SQL. Rehearse Flyway on a clone and check database connections, available memory and storage against the selected instance.
4. After approval open a PR from feature/cartmint-v2. Review changes and the source archive hash.
5. Require the existing CI workflow, repository protection checks and approvals. Confirm branch rules with the owner.
6. Merge only after explicit authorization. Record the resulting SHA and validate that build.
7. After separate deployment approval manually select that revision on Render. Allow a single instance to migrate. Check startup logs and /api/health before resuming traffic.
8. Apply the optional campaign only with catalog approval.
9. Verify HTTPS cookies, anonymous browse, sign-in, media and viewer. Use a disposable environment for purchase and refund checks. Check redacted errors and restart persistence.
10. Stop rollout for unexpected data changes, migration failures or unavailable media. Use the recovery guide.

## Studio H1

Use a verified backup and a single operator. Check for conflicting SKU STUDIO-DEMO-01, name Studio H1, assets Studio.glb and studio.jpg, category Headphones and other position-zero campaigns. Never overwrite a conflict. Use an approved loopback connection on 127.0.0.1 port 8080 to the intended instance. Verify the target before providing ADMIN_EMAIL and ADMIN_PASSWORD privately in the shell. From the repository root run (cd e2e && npm ci) then node e2e/install-studio.cjs. Unset both credentials afterwards. For a future remote installation use only an approved secured tunnel, never send credentials over public HTTP.

The installer adds one campaign with seven demo units. Repeat serially and verify the same product ID, first slide, gallery, model, stock and existing orders after restart. A matching product causes an early exit. For interrupted uploads inspect library references manually because image optimization can change file bytes. Resolve conflicts before retrying. Never copy a demo database to production.
