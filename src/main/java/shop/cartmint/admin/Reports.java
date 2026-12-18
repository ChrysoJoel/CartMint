package shop.cartmint.admin;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
public class Reports {
  private final JdbcTemplate db;

  Reports(JdbcTemplate db) {
    this.db = db;
  }

  static Timestamp start(LocalDate day) {
    return Timestamp.from(day.atStartOfDay(ZoneOffset.UTC).toInstant());
  }

  static final String CUSTOMERS = "role='CUSTOMER' AND email NOT LIKE 'guest-%@demo.invalid'";

  public Map<String, Object> overview(LocalDate from, LocalDate to) {
    if (to.isBefore(from) || to.isAfter(from.plusYears(5)))
      throw new ResponseStatusException(
          HttpStatus.BAD_REQUEST, "Choose a valid period up to five years.");
    Object[] span = {start(from), start(to.plusDays(1))};
    String range = " WHERE created_at>=? AND created_at<? ";
    String paid =
        " FROM order_items i JOIN shop_orders o ON o.id=i.order_id "
            + range
            + " AND o.status='PAID' ";
    var data =
        db.queryForMap(
            "SELECT COUNT(*) AS orders_count,COUNT(CASE WHEN fulfillment='PENDING' THEN 1 END) AS"
                + " pending,COALESCE(SUM(CASE WHEN status='PAID' THEN total-refunded END),0) AS"
                + " revenue,COALESCE(AVG(CASE WHEN status='PAID' THEN total-refunded END),0) AS"
                + " average_value FROM shop_orders"
                + range,
            span);
    data.put("breakdown",db.queryForList("""
        SELECT mode_name,
        SUM(CASE WHEN status='PAID' THEN total+discount ELSE 0 END) AS gross,
        SUM(CASE WHEN status='PAID' THEN discount ELSE 0 END) AS discounts,
        SUM(refunded) AS refunds,
        SUM(CASE WHEN status='PAID' THEN total-refunded ELSE 0 END) AS net,
        COUNT(CASE WHEN fulfillment='CANCELLED' THEN 1 END) AS cancelled,
        COUNT(CASE WHEN fulfillment='RETURNED' THEN 1 END) AS returned,
        COUNT(CASE WHEN status='PENDING' AND fulfillment='PENDING' THEN 1 END) AS pending,
        COUNT(CASE WHEN status='PAYMENT_FAILED' THEN 1 END) AS failed
        FROM shop_orders
        """+range+" GROUP BY mode_name",span));
    data.put(
        "daily",
        db.queryForList(
            "SELECT CAST(created_at AS DATE) AS sale_day,COUNT(*) AS orders_count,SUM(CASE WHEN"
                + " status='PAID' THEN total-refunded ELSE 0 END) AS revenue FROM shop_orders"
                + range
                + " GROUP BY CAST(created_at AS DATE) ORDER BY sale_day",
            span));
    data.put(
        "customers",
        db.queryForObject("SELECT COUNT(*) FROM accounts WHERE " + CUSTOMERS, Long.class));
    data.put(
        "growth",
        db.queryForList(
            "SELECT CAST(registered_at AS DATE) AS sale_day,COUNT(*) AS quantity FROM accounts"
                + " WHERE "
                + CUSTOMERS
                + " AND registered_at>=? AND registered_at<? GROUP BY CAST(registered_at AS DATE)"
                + " ORDER BY sale_day",
            span));
    data.put(
        "best",
        db.queryForList(
            "SELECT i.product_id,i.name,i.choice,SUM(i.quantity) AS units,SUM(i.quantity*i.price)"
                + " AS revenue"
                + paid
                + " GROUP BY i.product_id,i.name,i.choice ORDER BY units DESC LIMIT 10",
            span));
    data.put(
        "categories",
        db.queryForList(
            "SELECT i.category_snapshot AS name,SUM(i.quantity) AS units,SUM(i.quantity*i.price) AS"
                + " revenue"
                + paid
                + " GROUP BY i.category_snapshot ORDER BY revenue DESC",
            span));
    data.put(
        "recent",
        db.queryForList(
            "SELECT id,status,fulfillment,created_at,total FROM shop_orders"
                + range
                + " ORDER BY id DESC LIMIT 6",
            span));
    data.putAll(
        db.queryForMap(
            "SELECT COUNT(*) AS products,COUNT(CASE WHEN publication='PUBLISHED' AND visible=true"
                + " THEN 1 END) AS active FROM products WHERE parent_id IS NULL"));
    String stock =
        " FROM products p CROSS JOIN preferences s WHERE p.grouped=false AND p.enabled=true AND"
            + " p.publication='PUBLISHED' AND p.stock<=coalesce(p.threshold,s.threshold)";
    data.putAll(
        db.queryForMap(
            "SELECT COUNT(CASE WHEN stock=0 THEN 1 END) AS empty_count,COUNT(CASE WHEN stock>0 THEN"
                + " 1 END) AS low_count"
                + stock));
    data.put(
        "alerts",
        db.queryForList(
            "SELECT p.name,p.sku,p.stock,p.image_key" + stock + " ORDER BY stock,p.id LIMIT 8"));
    return data;
  }
}
