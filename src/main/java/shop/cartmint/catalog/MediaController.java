package shop.cartmint.catalog;

import java.net.URI;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class MediaController {
  private final JdbcTemplate db;
  private final MediaStorage storage;
  private final TransactionTemplate tx;

  MediaController(JdbcTemplate db, MediaStorage storage, TransactionTemplate tx) {
    this.db = db;
    this.storage = storage;
    this.tx = tx;
  }

  @PostMapping("/admin/media")
  synchronized Map<String, String> upload(@RequestParam MultipartFile file) {
    byte[] bytes = ImageOptimizer.encode(file);
    String id = UUID.randomUUID().toString();
    // Persist the intent before external I/O so a timeout or process crash is recoverable.
    db.update("INSERT INTO media(id,provider) VALUES (?,?)", id, storage.provider);
    try {
      storage.store(id, bytes);
      db.update("UPDATE media SET ready=true WHERE id=?", id);
      return Map.of("id", id);
    } catch (Exception e) {
      if (e instanceof InterruptedException) Thread.currentThread().interrupt();
      throw new ResponseStatusException(
          HttpStatus.BAD_GATEWAY, "Image storage unavailable. Retry the upload.");
    }
  }

  @GetMapping("/media/{key}")
  ResponseEntity<?> read(@PathVariable UUID key) {
    String id = key.toString();
    var rows =
        db.queryForList("SELECT provider FROM media WHERE id=? AND ready=true", String.class, id);
    if (rows.isEmpty()) return ResponseEntity.notFound().build();
    String source = rows.getFirst();
    if (!source.equals("local"))
      return ResponseEntity.status(302)
          .location(
              URI.create(
                  "https://res.cloudinary.com/" + source + "/image/upload/cartmint/" + id + ".jpg"))
          .build();
    var resource = new FileSystemResource(storage.root.resolve(id));
    if (!resource.isReadable()) return ResponseEntity.notFound().build();
    return ResponseEntity.ok()
        .cacheControl(CacheControl.maxAge(Duration.ofDays(7)))
        .contentType(MediaType.IMAGE_JPEG)
        .body(resource);
  }

  void validate(String id) {
    if (id != null
        && (!id.matches("[0-9a-f-]{36}")
            || db.queryForObject(
                    "SELECT COUNT(*) FROM media WHERE id=? AND ready=true", Integer.class, id)
                != 1))
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Image unavailable. Upload it again.");
  }

  @Scheduled(initialDelay = 60000, fixedDelay = 3600000)
  void cleanup() {
    // Prevent new references before releasing the catalog lock. Never hold it during network I/O.
    var stale =
        tx.execute(
            status -> {
              db.queryForObject(
                  "SELECT next_id FROM catalog_state WHERE id=1 FOR UPDATE", Long.class);
              var unused =
                  db.queryForList(
                      """
SELECT id,provider FROM media m WHERE created_at < ?
AND NOT EXISTS (SELECT 1 FROM products p WHERE p.image_key=m.id OR p.gallery LIKE CONCAT('%',m.id,'%'))
AND NOT EXISTS (SELECT 1 FROM categories c WHERE c.image=m.id OR c.banner=m.id OR c.icon=m.id)
LIMIT 100
""",
                      Timestamp.from(Instant.now().minus(Duration.ofDays(1))));
              for (var row : unused)
                db.update("UPDATE media SET ready=false WHERE id=?", row.get("id"));
              return unused;
            });
    for (var row : stale) {
      String id = (String) row.get("id");
      try {
        storage.delete(id, (String) row.get("provider"));
        db.update("DELETE FROM media WHERE id=? AND ready=false", id);
      } catch (Exception e) {
        if (e instanceof InterruptedException) {
          Thread.currentThread().interrupt();
          return;
        }
        org.slf4j.LoggerFactory.getLogger(getClass()).warn("Media cleanup will retry {}", id);
      }
    }
  }
}
