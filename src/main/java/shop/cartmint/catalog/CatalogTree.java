package shop.cartmint.catalog;

import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
record CatalogTree(Categories categories, JdbcTemplate db) {
  Set<Long> visibleIds() {
    return categories.visibleIds();
  }

  long lock() {
    return db.queryForObject("SELECT next_id FROM catalog_state WHERE id=1 FOR UPDATE", Long.class);
  }

  Category require(Long id) {
    return categories.findById(id).orElseThrow(() -> Category.invalid("Unknown category."));
  }
}
