package shop.cartmint.catalog;

import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import shop.cartmint.Activity;

@Service
public class StockService {
  final Products products;
  final CatalogTree tree;
  final Activity audit;

  StockService(Products products, CatalogTree tree, Activity audit) {
    this.products = products;
    this.tree = tree;
    this.audit = audit;
  }

  public record Batch(
      @NotEmpty @Size(max = 200) Map<Long, @NotNull Long> versions,
      @NotNull @Pattern(regexp = "ADJUST|DRAFT|PUBLISHED|ARCHIVED|DELETE|FEATURE|UNFEATURE")
          String action,
      Integer delta,
      @Size(max = 240) String reason) {}

  @Transactional
  public void apply(Batch batch) {
    tree.lock();
    for (var item : new TreeMap<>(batch.versions).entrySet()) {
      Product p = products.lock(item.getKey()).orElseThrow(CategoryController::conflict);
      if (p.version != item.getValue()) throw CategoryController.conflict();
      if (batch.action.equals("ADJUST")) {
        if (p.grouped
            || batch.delta == null
            || batch.delta == 0
            || batch.reason == null
            || batch.reason.isBlank())
          throw Category.invalid("Provide a nonzero adjustment and reason for each SKU.");
        long next = (long) p.stock + batch.delta;
        if (next < 0 || next > Integer.MAX_VALUE)
          throw Category.invalid("Invalid stock for " + p.sku);
        audit.stock(p.id, p.stock, (int) next, batch.reason);
        p.stock = (int) next;
        continue;
      }
      if (p.parentId != null) throw Category.invalid("Select a product, not a variant.");
      var children = products.findByParentIdOrderById(p.id);
      var old = CatalogController.summary(p);
      switch (batch.action) {
        case "DELETE" -> {
          if (!p.publication.equals("ARCHIVED")
              || tree.db()
                      .queryForObject(
                          "SELECT COUNT(*) FROM order_items i JOIN products p ON i.product_id=p.id"
                              + " WHERE p.id=? OR p.parent_id=?",
                          Integer.class,
                          p.id,
                          p.id)
                  > 0)
            throw Category.invalid("Only archived products without orders can be deleted.");
          products.deleteAll(children);
          products.flush();
          products.delete(p);
        }
        case "FEATURE", "UNFEATURE" -> p.featured = batch.action.equals("FEATURE");
        default -> {
          p.publication = batch.action;
          children.forEach(v -> v.publication = batch.action);
        }
      }
      audit.log(
          batch.action,
          "Product " + p.id,
          old,
          batch.action.equals("DELETE") ? null : CatalogController.summary(p),
          null);
    }
  }
}
