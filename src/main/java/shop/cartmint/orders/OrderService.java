package shop.cartmint.orders;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import shop.cartmint.catalog.Categories;
import shop.cartmint.catalog.Product;
import shop.cartmint.catalog.Products;

@Service
public class OrderService {
  public record ItemRequest(@Positive long productId, @Min(1) @Max(99) int quantity) {}

  public record Checkout(
      @NotNull UUID requestKey,
      @NotEmpty @Size(max = 40) List<@NotNull @Valid ItemRequest> items) {}

  public enum Outcome {
    SUCCESS,
    FAIL
  }

  public record Line(
      long productId, String name, BigDecimal price, int quantity, String imageKey) {}

  public record Summary(long id, String status, BigDecimal total, Instant createdAt) {}

  public record Receipt(Summary order, List<Line> items) {}

  private record Existing(long id, String signature) {}

  private final JdbcClient db;
  private final Products products;

  private final Categories categories;

  public OrderService(JdbcClient db, Products products, Categories categories) {
    this.categories = categories;
    this.db = db;
    this.products = products;
  }

  @Transactional
  public Receipt checkout(String email, Checkout request) {
    // Serialize checkouts per account, including simultaneous requests with the same key.
    long owner =
        db.sql("SELECT id FROM accounts WHERE email=? FOR UPDATE")
            .param(email)
            .query(Long.class)
            .single();
    var items = new TreeMap<Long, Integer>();
    for (ItemRequest item : request.items()) {
      if (items.put(item.productId(), item.quantity()) != null)
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Duplicate product in cart");
    }
    String signature =
        items.entrySet().stream()
            .map(e -> e.getKey() + "x" + e.getValue())
            .collect(Collectors.joining(","));
    String key = request.requestKey().toString();
    var prior =
        db.sql("SELECT id,cart_signature FROM shop_orders WHERE account_id=? AND request_key=?")
            .params(owner, key)
            .query((rs, n) -> new Existing(rs.getLong(1), rs.getString(2)))
            .optional();
    if (prior.isPresent()) {
      if (!prior.get().signature().equals(signature))
        throw conflict("Checkout key belongs to another cart");
      return receipt(email, prior.get().id());
    }
    var lines = new ArrayList<Line>();
    var visible = categories.visibleIds();
    for (var item : items.entrySet()) {
      Product p = products.findById(item.getKey()).orElseThrow(() -> missing("Product"));
      if (p.categoryId != null && !visible.contains(p.categoryId))
        throw conflict("Product unavailable");
      if (p.stock < item.getValue()) throw conflict(p.name + " has insufficient stock");
      lines.add(new Line(p.id, p.name, p.price, item.getValue(), p.imageKey));
    }
    BigDecimal total = total(lines);
    var keys = new GeneratedKeyHolder();
    db.sql(
            "INSERT INTO shop_orders(account_id,request_key,cart_signature,status,total)"
                + " VALUES(?,?,?,'PENDING',?)")
        .params(owner, key, signature, total)
        .update(keys, "id");
    long id = Objects.requireNonNull(keys.getKey()).longValue();
    for (Line l : lines)
      db.sql("INSERT INTO order_items(order_id,product_id,name,price,quantity) VALUES(?,?,?,?,?)")
          .params(id, l.productId(), l.name(), l.price(), l.quantity())
          .update();
    return receipt(email, id);
  }

  static BigDecimal total(List<Line> lines) {
    return lines.stream()
        .map(l -> l.price().multiply(BigDecimal.valueOf(l.quantity())))
        .reduce(BigDecimal.ZERO, BigDecimal::add);
  }

  @Transactional
  public Receipt pay(String email, long id, Outcome outcome) {
    // Lock the order first, then products in ascending ID order for all buyers.
    String status =
        db.sql(
                """
                SELECT o.status FROM shop_orders o WHERE o.id=?
                AND o.account_id=(SELECT id FROM accounts WHERE email=?) FOR UPDATE
                """)
            .params(id, email)
            .query(String.class)
            .optional()
            .orElseThrow(() -> missing("Order"));
    if (status.equals("PAID")) return receipt(email, id);
    String next = "PAYMENT_FAILED";
    if (outcome == Outcome.SUCCESS) {
      for (Line l : lines(id)) {
        Product p = products.lock(l.productId()).orElseThrow(() -> missing("Product"));
        if (p.stock < l.quantity()) throw conflict(p.name + " is out of stock");
        p.stock -= l.quantity();
      }
      next = "PAID";
    }
    db.sql("UPDATE shop_orders SET status=? WHERE id=?").params(next, id).update();
    return receipt(email, id);
  }

  private static final String OWNED =
      "SELECT o.id,o.status,o.total,o.created_at FROM shop_orders o JOIN accounts a ON"
          + " a.id=o.account_id WHERE a.email=?";

  @Transactional(readOnly = true)
  public List<Summary> history(String email) {
    return db.sql(OWNED + " ORDER BY o.id DESC").param(email).query(OrderService::summary).list();
  }

  @Transactional(readOnly = true)
  public Receipt receipt(String email, long id) {
    Summary order =
        db.sql(OWNED + " AND o.id=?")
            .params(email, id)
            .query(OrderService::summary)
            .optional()
            .orElseThrow(() -> missing("Order"));
    return new Receipt(order, lines(id));
  }

  private static Summary summary(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
    return new Summary(
        rs.getLong("id"),
        rs.getString("status"),
        rs.getBigDecimal("total"),
        rs.getTimestamp("created_at").toInstant());
  }

  private List<Line> lines(long id) {
    return db.sql(
            "SELECT i.product_id,i.name,i.price,i.quantity,p.image_key FROM order_items i JOIN"
                + " products p ON p.id=i.product_id WHERE i.order_id=? ORDER BY product_id")
        .param(id)
        .query(
            (rs, n) ->
                new Line(
                    rs.getLong(1),
                    rs.getString(2),
                    rs.getBigDecimal(3),
                    rs.getInt(4),
                    rs.getString(5)))
        .list();
  }

  private static ResponseStatusException conflict(String reason) {
    return new ResponseStatusException(HttpStatus.CONFLICT, reason);
  }

  private static ResponseStatusException missing(String thing) {
    return new ResponseStatusException(HttpStatus.NOT_FOUND, thing + " not found");
  }
}
