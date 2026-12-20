package shop.cartmint.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import shop.cartmint.Activity;

@RestController
@RequestMapping("/api")
class StoreController {
  private final JdbcTemplate db;
  private final CatalogTree tree;
  private final MediaController media;
  private final Activity activity;

  StoreController(JdbcTemplate db, CatalogTree tree, MediaController media, Activity activity) {
    this.db = db;
    this.tree = tree;
    this.media = media;
    this.activity = activity;
  }

  @GetMapping("/settings")
  Map<String, Object> settings() {
    var settings = db.queryForMap("SELECT * FROM preferences WHERE id=1");
    settings.put(
        "brands",
        db.queryForList(
            "SELECT id,name,logo,description FROM brands WHERE visible=true AND archived=false"
                + " ORDER BY name"));
    settings.put("popular",db.queryForList("""
        SELECT coalesce(p.parent_id,p.id) FROM order_items i
        JOIN shop_orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id
        WHERE o.status='PAID' AND o.fulfillment NOT IN ('RETURNED','CANCELLED')
        GROUP BY coalesce(p.parent_id,p.id) ORDER BY sum(i.quantity) DESC,coalesce(p.parent_id,p.id)
        """, Long.class));
    return settings;
  }

  record Settings(
      @NotBlank @Size(max = 80) String name,
      String logo,
      @Size(max = 500) String description,
      @Email @Size(max = 190) String contact,
      @Size(max = 300) String support,
      @Min(0) int threshold,
      @Min(1) @Max(100) int pageSize,
      long version) {}

  @PutMapping("/admin/settings")
  @Transactional
  void settings(@RequestBody @Valid Settings s) {
    tree.lock();
    media.validate(s.logo);
    var old = settings();
    old.remove("brands");
    if (db.update(
            "UPDATE preferences SET"
                + " name=?,logo=?,description=?,contact=?,support=?,threshold=?,page_size=?,version=version+1"
                + " WHERE id=1 AND version=?",
            s.name.strip(),
            s.logo,
            s.description,
            s.contact,
            s.support,
            s.threshold,
            s.pageSize,
            s.version)
        != 1) throw CategoryController.conflict();
    activity.log("Settings", "Store", old, s, null);
  }

  record Brand(
      String id,
      @NotBlank @Size(max = 90) String name,
      @Size(max = 500) String description,
      String logo,
      boolean visible,
      boolean archived,
      long version) {}

  @GetMapping("/admin/brands")
  List<Map<String, Object>> brands() {
    return db.queryForList(
        "SELECT b.*,(SELECT count(*) FROM products p WHERE p.brand_id=b.id AND p.parent_id IS NULL)"
            + " AS quantity FROM brands b ORDER BY name");
  }

  @PostMapping("/admin/brands")
  @Transactional
  void brand(@RequestBody @Valid Brand b) {
    tree.lock();
    media.validate(b.logo);
    String name = b.name.strip();
    if (db.queryForObject(
            "SELECT count(*) FROM brands WHERE lower(name)=lower(?) AND id<>?",
            Integer.class,
            name,
            Objects.toString(b.id, ""))
        > 0) throw Category.invalid("Duplicate brand.");
    String id = b.id == null ? UUID.randomUUID().toString() : b.id;
    var old = db.queryForList("SELECT * FROM brands WHERE id=?", id);
    if (b.id == null)
      db.update(
          "INSERT INTO brands(id,name,description,logo,visible,archived) VALUES(?,?,?,?,?,?)",
          id,
          name,
          b.description,
          b.logo,
          b.visible,
          b.archived);
    else if (db.update(
            "UPDATE brands SET name=?,description=?,logo=?,visible=?,archived=?,version=version+1"
                + " WHERE id=? AND version=?",
            name,
            b.description,
            b.logo,
            b.visible,
            b.archived,
            id,
            b.version)
        != 1) throw CategoryController.conflict();
    activity.log("Brand saved", "Brand " + id, old, b, null);
  }

  record Position(@NotNull Long id, long version) {}

  @PostMapping("/admin/positions")
  @Transactional
  void positions(@RequestBody @Valid List<Position> items) {
    tree.lock();
    var byId = new HashMap<Long, Category>();
    tree.categories().findAll().forEach(c -> byId.put(c.id, c));
    if (items.size() != byId.size()) throw CategoryController.conflict();
    int i = 0;
    for (var item : items) {
      var c = byId.remove(item.id);
      if (c == null) throw CategoryController.conflict();
      if (!c.version.equals(item.version)) throw CategoryController.conflict();
      if (c.positionIndex != i)
        activity.log("Reordered", "Category " + item.id, c.positionIndex, i, null);
      c.positionIndex = i++;
    }
  }
}
