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
      @NotEmpty @Size(max = 40) List<@NotNull @Valid ItemRequest> items,
      @Pattern(regexp="[A-Z0-9_-]{0,32}") String coupon, UUID addressId) {
    public Checkout(UUID key,List<ItemRequest> items){this(key,items,null,null);}
  }
  @org.springframework.beans.factory.annotation.Autowired Coupons coupons;
  @org.springframework.beans.factory.annotation.Autowired org.springframework.jdbc.core.JdbcTemplate sql;
  @org.springframework.beans.factory.annotation.Value("${PAYMENT_MODE:DEMO}") String mode;

  @org.springframework.beans.factory.annotation.Value("${DEMO_STUDIO_PRODUCT_ID:0}")
  private long demoStudioId;

  public enum Outcome {
    SUCCESS,
    FAIL
  }

  public record Line(
      long productId,
      String name,
      BigDecimal price,
      int quantity,
      String imageKey,
      String choice,
      String sku,
      String category) {}

  public record Summary(
      long id, String status, BigDecimal total, Instant createdAt, String fulfillment,String mode) {}

  public record Receipt(Summary order, List<Line> items) {}

  private record Existing(long id, String signature) {}

  private final JdbcClient db;
  private final Products products;

  private final Categories categories;

  private final shop.cartmint.Activity activity;

  public OrderService(
      shop.cartmint.Activity activity, JdbcClient db, Products products, Categories categories) {
    this.activity = activity;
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
    if(request.addressId()!=null||request.coupon()!=null)signature+="|"+request.addressId()+"|"+request.coupon();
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
    var lookup = new HashMap<Long, Product>();
    products.findAllById(items.keySet()).forEach(p -> lookup.put(p.id, p));
    for (var item : items.entrySet()) {
      Product p = lookup.get(item.getKey());
      if (p == null) throw missing("Product");
      if (!p.sellable()) throw conflict("Product unavailable");
      if (p.categoryId != null && !visible.contains(p.categoryId))
        throw conflict("Product unavailable");
      if (p.stock < item.getValue()) throw conflict(p.name + " has insufficient stock");
      lines.add(
          new Line(
              p.id,
              p.name,
              p.price,
              item.getValue(),
              p.imageKey,
              p.combination,
              p.sku,
              p.category));
    }
    BigDecimal total = total(lines);
    String address=null;
    if(request.addressId()!=null)address=db.sql("SELECT details FROM addresses WHERE owner_id=? AND id=?").params(owner,request.addressId().toString()).query(String.class).optional().orElseThrow(()->missing("Address"));
    BigDecimal discount=BigDecimal.ZERO;
    if(request.coupon()!=null&&!request.coupon().isBlank()){
      var quote=coupons.calculate(owner,request);
      discount=quote.get("discount");total=total.subtract(discount);
      if(total.compareTo(quote.get("total"))!=0)throw conflict("Prices changed");
    }
    if(mode.equals("RAZORPAY_TEST")&&(address==null||total.compareTo(BigDecimal.ONE)<0))throw conflict("Select an address and ensure at least INR 1 payable");
    var keys = new GeneratedKeyHolder();
    db.sql(
            "INSERT INTO shop_orders(account_id,request_key,cart_signature,status,total)"
                + " VALUES(?,?,?,'PENDING',?)")
        .params(owner, key, signature, total)
        .update(keys, "id");
    long id = Objects.requireNonNull(keys.getKey()).longValue();
    sql.update("UPDATE shop_orders SET delivery=?,coupon=?,discount=?,mode_name=? WHERE id=?",address,discount.signum()==0?null:request.coupon(),discount,mode,id);
    for (Line l : lines)
      db.sql(
              "INSERT INTO"
                  + " order_items(order_id,product_id,name,price,quantity,choice,sku,category_snapshot)"
                  + " VALUES(?,?,?,?,?,?,?,?)")
          .params(
              id,
              l.productId(),
              l.name(),
              l.price(),
              l.quantity(),
              l.choice(),
              l.sku(),
              l.category())
          .update();
    activity.log("Created", "Order " + id, null, "PENDING", null);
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
    if(!"DEMO".equals(sql.queryForObject("SELECT mode_name FROM shop_orders WHERE id=?",String.class,id)))throw conflict("Use test checkout");
    if (status.equals("PAID")) return receipt(email, id);
    if (!db.sql("SELECT fulfillment FROM shop_orders WHERE id=?")
        .param(id)
        .query(String.class)
        .single()
        .equals("PENDING")) throw conflict("Order closed");
    String next = "PAYMENT_FAILED";
    if (outcome == Outcome.SUCCESS) {
      coupons.redeem(id);
      var visible = categories.visibleIds();
      for (Line l : lines(id)) {
        Product p = products.lock(l.productId()).orElseThrow(() -> missing("Product"));
        if (!p.sellable() || p.categoryId != null && !visible.contains(p.categoryId))
          throw conflict("Product unavailable");
        if (p.stock < l.quantity()) throw conflict(p.name + " is out of stock");
        activity.stock(p.id, p.stock, p.stock - l.quantity(), "Order " + id);
        p.stock -= l.quantity();
        // Only the operator-designated Studio unit can recycle a simulated sale.
        if ("DEMO".equals(mode) && demoStudioId > 0 && p.id == demoStudioId
            && p.parentId == null && "STUDIO-DEMO-01".equals(p.sku) && p.sku.equals(l.sku())) {
          int marked = sql.update(
              "UPDATE order_items SET demo_replenished=true WHERE order_id=? AND product_id=? AND demo_replenished=false",
              id, p.id);
          if (marked != 1) throw conflict("Unexpected demo order line");
          activity.stock(p.id, p.stock, p.stock + l.quantity(), "Demo replenishment order " + id);
          p.stock += l.quantity();
        }
      }
      next = "PAID";
    }
    db.sql("UPDATE shop_orders SET status=?,fulfillment=? WHERE id=?")
        .params(next, next.equals("PAID") ? "CONFIRMED" : "PENDING", id)
        .update();
    sql.update("INSERT INTO payment_events(id,order_id,kind) VALUES(?,?,?)",UUID.randomUUID().toString(),id,"DEMO_"+next);
    if(next.equals("PAID"))sql.update("UPDATE shop_orders SET paid_at=CURRENT_TIMESTAMP WHERE id=?",id);
    activity.log("Simulated payment", "Order " + id, status, next, null);
    return receipt(email, id);
  }

  private static final String OWNED =
      "SELECT o.id,o.status,o.total,o.created_at,o.fulfillment,o.mode_name FROM shop_orders o JOIN accounts a"
          + " ON a.id=o.account_id WHERE a.email=?";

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
        rs.getTimestamp("created_at").toInstant(),
        rs.getString("fulfillment"),rs.getString("mode_name"));
  }

  private List<Line> lines(long id) {
    return db.sql(
            "SELECT"
                + " i.product_id,i.name,i.price,i.quantity,p.image_key,i.choice,i.sku,i.category_snapshot"
                + " FROM order_items i JOIN products p ON p.id=i.product_id WHERE i.order_id=?"
                + " ORDER BY product_id")
        .param(id)
        .query(
            (rs, n) ->
                new Line(
                    rs.getLong(1),
                    rs.getString(2),
                    rs.getBigDecimal(3),
                    rs.getInt(4),
                    rs.getString(5),
                    rs.getString(6),
                    rs.getString(7),
                    rs.getString(8)))
        .list();
  }

  private static ResponseStatusException conflict(String reason) {
    return new ResponseStatusException(HttpStatus.CONFLICT, reason);
  }

  private static ResponseStatusException missing(String thing) {
    return new ResponseStatusException(HttpStatus.NOT_FOUND, thing + " not found");
  }
}
