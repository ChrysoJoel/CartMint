package shop.cartmint.orders;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import shop.cartmint.Activity;
import shop.cartmint.catalog.Products;

@Service
public class Fulfillment {
  static final Map<String, List<String>> NEXT =
      Map.of(
          "PENDING",
          List.of("CANCELLED"),
          "CONFIRMED",
          List.of("PROCESSING", "CANCELLED"),
          "PROCESSING",
          List.of("SHIPPED", "CANCELLED"),
          "SHIPPED",
          List.of("DELIVERED"),
          "DELIVERED",
          List.of("RETURNED"));
  private final JdbcTemplate db;
  private final Products products;
  private final Activity activity;

  public Fulfillment(JdbcTemplate db, Products products, Activity activity) {
    this.db = db;
    this.products = products;
    this.activity = activity;
  }

  @Transactional
  public void advance(long id, String expected, String next) {
    var row =
        db.queryForList("SELECT fulfillment,status FROM shop_orders WHERE id=? FOR UPDATE", id);
    if (row.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Order unavailable");
    if(db.queryForObject("SELECT held_until IS NOT NULL FROM shop_orders WHERE id=?",Boolean.class,id))throw new ResponseStatusException(HttpStatus.CONFLICT,"Wait for payment reservation expiry");
    String prior = (String) row.getFirst().get("fulfillment");
    if (!prior.equals(expected) || !NEXT.getOrDefault(prior, List.of()).contains(next))
      throw new ResponseStatusException(
          HttpStatus.CONFLICT, "Invalid transition. Refresh the order.");
    if ("PAID".equals(row.getFirst().get("status"))
        && Set.of("CANCELLED", "RETURNED").contains(next)) {
      for (var line :
          db.queryForList(
              "SELECT product_id,quantity FROM order_items WHERE order_id=? AND demo_replenished=false ORDER BY product_id",
              id)) {
        var p = products.lock(((Number) line.get("product_id")).longValue()).orElseThrow();
        int old = p.stock;
        p.stock = Math.addExact(old, ((Number) line.get("quantity")).intValue());
        activity.stock(p.id, old, p.stock, next + " order " + id);
      }
    }
    db.update("UPDATE shop_orders SET fulfillment=? WHERE id=?", next, id);
    activity.log("Fulfillment", "Order " + id, prior, next, null);
  }
}
