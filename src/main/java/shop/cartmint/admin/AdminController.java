package shop.cartmint.admin;

import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import shop.cartmint.orders.Fulfillment;

@RestController
@RequestMapping("/api/admin")
class AdminController {
  private final JdbcTemplate db;
  private final Reports reports;
  private final Fulfillment fulfillment;

  AdminController(JdbcTemplate db, Reports reports, Fulfillment fulfillment) {
    this.db = db;
    this.reports = reports;
    this.fulfillment = fulfillment;
  }

  @GetMapping("/reports")
  Map<String, Object> reports(@RequestParam LocalDate from, @RequestParam LocalDate to) {
    return reports.overview(from, to);
  }

  @GetMapping("/customers")
  Map<String, Object> customers(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "false") boolean buyers) {
    String where =
        " FROM accounts a WHERE "
            + Reports.CUSTOMERS
            + " AND lower(email) LIKE ? "
            + (buyers
                ? " AND EXISTS(SELECT 1 FROM shop_orders o WHERE o.account_id=a.id AND"
                    + " status='PAID')"
                : "");
    String term = "%" + q.toLowerCase(Locale.ROOT) + "%";
    var users =
        db.queryForList(
            "SELECT a.id,a.email,a.registered_at" + where + " ORDER BY a.id DESC LIMIT 20 OFFSET ?",
            term,
            Math.max(0L, page * 20L));
    if (!users.isEmpty()) {
      var ids = users.stream().map(u -> u.get("id")).toArray();
      var rows =
          db.queryForList(
              "SELECT account_id,MAX(created_at) AS latest,COUNT(CASE WHEN status='PAID' THEN 1"
                  + " END) AS purchases,SUM(CASE WHEN status='PAID' THEN total ELSE 0 END) AS spent"
                  + " FROM shop_orders WHERE account_id IN ("
                  + String.join(",", Collections.nCopies(ids.length, "?"))
                  + ") GROUP BY account_id",
              ids);
      for (var u : users)
        for (var r : rows) if (u.get("id").equals(r.get("account_id"))) u.putAll(r);
    }
    return Map.of(
        "items", users, "total", db.queryForObject("SELECT count(*)" + where, Long.class, term));
  }

  @GetMapping("/orders")
  Map<String, Object> orders(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "") String state,
      @RequestParam(required = false) Long customer,
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to,
      @RequestParam(defaultValue = "0") int page) {
    String filter =
        " FROM shop_orders o JOIN accounts a ON a.id=o.account_id WHERE (lower(a.email) LIKE ? OR"
            + " CONCAT('#',o.id) LIKE ?)";
    List<Object> args =
        new ArrayList<>(List.of("%" + q.toLowerCase(Locale.ROOT) + "%", "%" + q + "%"));
    if (!state.isBlank()) {
      filter += " AND (o.fulfillment=? OR o.status=?)";
      args.add(state);
      args.add(state);
    }
    if (customer != null) {
      filter += " AND o.account_id=?";
      args.add(customer);
    }
    if (from != null) {
      filter += " AND o.created_at>=?";
      args.add(Reports.start(from));
    }
    if (to != null) {
      filter += " AND o.created_at<?";
      args.add(Reports.start(to.plusDays(1)));
    }
    long total = db.queryForObject("SELECT COUNT(*)" + filter, Long.class, args.toArray());
    args.add(Math.max(0L, page * 20L));
    return Map.of(
        "total",
        total,
        "items",
        db.queryForList(
            "SELECT o.id,o.created_at,o.status,o.fulfillment,o.total,a.email"
                + filter
                + " ORDER BY o.id DESC LIMIT 20 OFFSET ?",
            args.toArray()));
  }

  @GetMapping("/orders/{id}")
  Map<String, Object> order(@PathVariable long id) {
    var rows =
        db.queryForList(
            "SELECT o.id,o.created_at,o.status,o.fulfillment,o.total,a.email FROM shop_orders o"
                + " JOIN accounts a ON a.id=o.account_id WHERE o.id=?",
            id);
    if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    var order = rows.getFirst();
    order.put(
        "lines",
        db.queryForList(
            "SELECT name,price,quantity,sku,choice FROM order_items WHERE order_id=?", id));
    order.put(
        "events",
        db.queryForList(
            "SELECT happened,operation,new_value FROM activity WHERE subject=? ORDER BY happened",
            "Order " + id));
    return order;
  }

  record Transition(String expected, String next) {}

  @PostMapping("/orders/{id}")
  void transition(@PathVariable long id, @RequestBody Transition t) {
    fulfillment.advance(id, t.expected, t.next);
  }

  @GetMapping("/activity")
  List<Map<String, Object>> logs(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "false") boolean stock,
      @RequestParam(defaultValue = "0") int page) {
    String term = "%" + q.toLowerCase(Locale.ROOT) + "%";
    return db.queryForList(
        "SELECT * FROM activity WHERE (lower(operation) LIKE ? OR lower(subject) LIKE ? OR"
            + " lower(actor) LIKE ?) "
            + (stock ? "AND operation='Stock' " : "")
            + " ORDER BY happened DESC,id LIMIT 50 OFFSET ?",
        term,
        term,
        term,
        Math.max(0L, page * 50L));
  }

  @GetMapping("/stock")
  Map<String, Object> stock(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "All") String filter,
      @RequestParam(defaultValue = "Low first") String sort,
      @RequestParam(defaultValue = "0") int page) {
    String source =
        """
FROM (SELECT p.id,p.sku,p.version,p.stock,CONCAT(p.name,' ',COALESCE(p.combination,'')) AS name,
COALESCE(p.threshold,s.threshold) AS threshold,
CASE WHEN p.enabled=false THEN 'Disabled' WHEN p.stock=0 THEN 'OUT'
WHEN p.stock<=COALESCE(p.threshold,s.threshold) THEN 'LOW' ELSE 'Available' END AS status
FROM products p CROSS JOIN preferences s WHERE p.grouped=false) inventory
WHERE (LOWER(name) LIKE ? OR LOWER(sku) LIKE ?) AND (?='All' OR status=?)
""";
    String order =
        switch (sort) {
          case "Name" -> "name";
          case "High first" -> "stock DESC";
          default -> "stock";
        };
    String term = "%" + q.toLowerCase(Locale.ROOT) + "%";
    return Map.of(
        "items",
        db.queryForList(
            "SELECT * " + source + " ORDER BY " + order + ",id LIMIT 20 OFFSET ?",
            term,
            term,
            filter,
            filter,
            Math.max(0L, page * 20L)),
        "total",
        db.queryForObject("SELECT COUNT(*) " + source, Long.class, term, term, filter, filter));
  }
}
