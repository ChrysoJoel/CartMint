package shop.cartmint;

import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class Readiness {
  private final JdbcTemplate database;

  Readiness(JdbcTemplate database) {
    this.database = database;
  }

  @GetMapping("/api/health")
  ResponseEntity<Map<String, String>> health() {
    try {
      // Verify the migrated schema even for an empty catalog. Never read product data.
      database.query("SELECT id, version FROM products WHERE 1=0",
          statement -> statement.setQueryTimeout(2), result -> { });
      return ResponseEntity.ok(Map.of("status", "UP"));
    } catch (DataAccessException unavailable) {
      return ResponseEntity.status(503).body(Map.of("status", "DOWN"));
    }
  }
}
