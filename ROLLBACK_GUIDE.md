# Backup and recovery

Pause writes and jobs. Record application SHA, schema history and row counts. Use private, encrypted storage and restricted access. Export MySQL with mysqldump --single-transaction --routines --triggers or PostgreSQL with pg_dump -Fc using private client configuration. Copy the matching media volume or versioned Cloudinary originals and metadata. Create SHA-256 manifests and verify each copy.

Create an empty isolated database on the same engine version. Restore with mysql reading the dump on stdin or pg_restore --exit-on-error against the empty database. Attach a copy of media. Disable outbound services and use DEMO. Compare schema versions, row counts, SKU links, order lines, address snapshots, payments, refunds, coupon claims, wishlist entries and media hashes. Run the target image once and verify Flyway checksums and successful history through V7. Repeat startup and compare records before release.

If migration fails, keep writes paused, preserve logs and the failed state privately and diagnose on another copy. MySQL DDL can commit partially. Never blindly repair history or replay SQL. Recover the previous application with its matching pre-migration database and images on separate infrastructure. Verify health and reconcile any intervening writes, captures and reservations before authorized cutover. Prefer a forward fix if new orders exist.
