package shop.cartmint.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class CatalogController {
  private final shop.cartmint.Activity audit;
  private final Products products;
  private final CatalogTree tree;
  private final MediaController media;

  CatalogController(
      shop.cartmint.Activity audit, Products products, CatalogTree tree, MediaController media) {
    this.audit = audit;
    this.products = products;
    this.tree = tree;
    this.media = media;
  }

  @org.springframework.beans.factory.annotation.Autowired private ModelLibrary models;

  public record Edit(
      @Valid Studio studio, @Size(max=36) String modelId,
      @NotBlank @Size(max = 120) String name,
      @NotNull Long categoryId,
      @NotBlank @Size(max = 500) String description,
      @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal price,
      @NotNull @Min(0) Integer stock,
      @NotBlank String imageKey,
      @NotEmpty @Size(max = 20) List<@NotBlank @Size(max = 40) String> gallery,
      @NotNull @Size(max = 24)
          Map<@NotBlank @Size(max = 48) String, @NotNull @Size(max = 160) String> specs,
      Long version,
      @Pattern(regexp = "[A-Za-z0-9_.-]{1,64}") String sku,
      @Size(max = 64) String barcode,
      @Size(max = 5000) String details,
      @Size(max = 36) String brandId,
      @Positive @Digits(integer = 10, fraction = 2) BigDecimal originalPrice,
      @PositiveOrZero @Digits(integer = 10, fraction = 2) BigDecimal cost,
      @PositiveOrZero @Digits(integer = 10, fraction = 2) BigDecimal weightGrams,
      @Size(max = 100) String dimensions,
      @Min(0) Integer threshold,
      @Pattern(regexp = "DRAFT|PUBLISHED|ARCHIVED") String publication,
      Boolean visible,
      boolean featured,
      @Size(max = 240) String reason,
      @Size(max = 100) List<@NotNull @Valid Choice> variants) {}

  public record Choice(
      @Valid Studio studio, @Size(max=36) String modelId,
      Long id,
      Long version,
      @NotBlank @Size(max = 180) String combination,
      @NotBlank @Pattern(regexp = "[A-Za-z0-9_.-]{1,64}") String sku,
      @Positive @NotNull @Digits(integer = 10, fraction = 2) BigDecimal price,
      @Min(0) int stock,
      @NotBlank String imageKey,
      boolean enabled,
      @Min(0) Integer threshold) {}

  @GetMapping("/admin/products")
  public List<Product> all() {
    return products.findAll(Sort.by("id"));
  }

  @GetMapping("/products")
  public List<Product> list() {
    var visible = tree.visibleIds();
    return all().stream()
        .filter(p -> p.visible && p.enabled && "PUBLISHED".equals(p.publication))
        .filter(p -> p.categoryId == null || visible.contains(p.categoryId))
        .toList();
  }

  @PostMapping("/admin/products")
  @ResponseStatus(HttpStatus.CREATED)
  @Transactional
  public Product create(@Valid @RequestBody Edit edit) {
    tree.lock();
    return apply(new Product(), edit);
  }

  @PutMapping("/admin/products/{id}")
  @Transactional
  public Product update(@PathVariable long id, @Valid @RequestBody Edit edit) {
    tree.lock();
    Product p =
        products
            .lock(id)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
    if (edit.version() == null || edit.version() != p.version) throw CategoryController.conflict();
    return apply(p, edit);
  }

  private Product apply(Product p, Edit e) {
    if (p.parentId != null) throw Category.invalid("Edit variants through the parent.");
    var c = tree.require(e.categoryId);
    var choices = e.variants == null ? List.<Choice>of() : e.variants;
    boolean creating = p.id == null;
    if (!choices.isEmpty() && e.stock != 0)
      throw Category.invalid("Stock belongs on variants only.");
    if (!choices.isEmpty()
        && !p.grouped
        && !creating
        && tree.db()
                .queryForObject(
                    "SELECT count(*) FROM order_items WHERE product_id=?", Integer.class, p.id)
            > 0) throw Category.invalid("Duplicate this ordered item to create variants.");
    if (e.originalPrice != null && e.originalPrice.compareTo(e.price) < 0)
      throw Category.invalid("Original price must cover the selling price.");
    if (e.brandId != null
        && tree.db()
                .queryForObject("SELECT count(*) FROM brands WHERE id=?", Integer.class, e.brandId)
            == 0) throw Category.invalid("Unknown brand.");
    var old = creating ? null : summary(p);
    int before = p.stock;
    var previous = creating ? List.<Product>of() : products.lockChildren(p.id);
    var children = new HashMap<Long, Product>();
    previous.forEach(v -> children.put(v.id, v));
    var keys = new HashSet<String>();
    var ids = new HashSet<Long>();
    c.check(e.specs);
    if (!e.gallery.contains(e.imageKey) || new HashSet<>(e.gallery).size() != e.gallery.size())
      throw Category.invalid("Choose a primary image and remove duplicates.");
    for (String key : e.gallery) {
      if (key.equals(p.imageKey) || (p.gallery != null && p.gallery.contains(key))) continue;
      if (key.matches("[a-zA-Z0-9_-]{1,35}")
          && tree.db()
                  .queryForObject(
                      "SELECT count(*) FROM products WHERE image_key=?", Integer.class, key)
              > 0) continue;
      media.validate(key);
    }
    p.sku =
        e.sku == null
            ? (creating ? "CM-" + UUID.randomUUID() : p.sku)
            : e.sku.toUpperCase(Locale.ROOT);
    p.barcode = e.barcode;
    p.details = e.details;
    p.brandId = e.brandId;
    p.originalPrice = e.originalPrice;
    p.cost = e.cost;
    p.dimensions = e.dimensions;
    p.weightGrams = e.weightGrams;
    p.threshold = e.threshold;
    p.publication = e.publication == null ? "PUBLISHED" : e.publication;
    p.visible = !Boolean.FALSE.equals(e.visible);
    p.featured = e.featured;
    p.grouped = !choices.isEmpty();
    p.name = e.name.strip();
    p.category = c.name;
    p.categoryId = c.id;
    p.specs = e.specs;
    p.description = e.description.strip();
    p.price = e.price;
    p.stock = e.stock;
    p.imageKey = e.imageKey;
    p.gallery = e.gallery;
    models.assign(p,e.modelId,e.studio,p.gallery);
    products.saveAndFlush(p);
    String reason = creating ? "Initial inventory" : e.reason;
    recordStock(p, before, reason);
    audit.log(creating ? "Created" : "Edited", "Product " + p.id, old, summary(p), null);
    for (Choice v : choices) {
      String label = canonical(v.combination);
      if (!keys.add(label.toLowerCase(Locale.ROOT)))
        throw Category.invalid("Duplicate combination");
      Product child;
      if (v.id == null) child = new Product();
      else {
        if (!ids.add(v.id)) throw Category.invalid("Repeated variant");
        child = Optional.ofNullable(children.get(v.id)).orElseThrow(CategoryController::conflict);
        if (!p.id.equals(child.parentId) || !Objects.equals(v.version, child.version))
          throw CategoryController.conflict();
        if (!label.equals(child.combination))
          throw Category.invalid("Disable existing combinations instead of renaming them.");
      }
      var prior = child.id == null ? null : summary(child);
      int was = child.stock;
      if (!p.gallery.contains(v.imageKey))
        throw Category.invalid("Choose a gallery image for each variant.");
      models.assign(child,v.modelId,v.studio,p.gallery);
      child.name = p.name;
      child.parentId = p.id;
      child.combination = label;
      child.categoryId = c.id;
      child.category = c.name;
      child.specs = p.specs;
      child.brandId = p.brandId;
      child.description = p.description;
      child.publication = p.publication;
      child.visible = p.visible;
      child.sku = v.sku.toUpperCase(Locale.ROOT);
      child.price = v.price;
      child.stock = v.stock;
      child.enabled = v.enabled;
      child.imageKey = v.imageKey;
      child.threshold = v.threshold == null ? p.threshold : v.threshold;
      if (child.id == null) products.save(child);
      recordStock(child, was, prior == null ? "Initial variant" : reason);
      if (!Objects.equals(prior, summary(child)))
        audit.log("Variant", "Product " + child.id, prior, summary(child), null);
    }
    if (previous.stream().anyMatch(x -> !ids.contains(x.id)))
      throw Category.invalid("Keep existing variants and disable unavailable choices.");
    return p;
  }

  private void recordStock(Product p, int old, String reason) {
    if (p.stock != old && (reason == null || reason.isBlank()))
      throw Category.invalid("Give a reason for stock changes.");
    audit.stock(p.id, old, p.stock, reason);
  }

  static String summary(Product p) {
    return p.name
        + " · "
        + p.sku
        + " · "
        + p.price
        + " · "
        + p.category
        + " · "
        + p.publication
        + " · visible="
        + p.visible
        + " · enabled="
        + p.enabled
        + " · featured="
        + p.featured
        + " · brand="
        + p.brandId
        + " · image="
        + p.imageKey;
  }

  static String canonical(String text) {
    var parts = new TreeMap<String, String>(String.CASE_INSENSITIVE_ORDER);
    for (String pair : text.split(" / ")) {
      var kv = pair.split(": ", 2);
      if (kv.length != 2
          || kv[0].isBlank()
          || kv[1].isBlank()
          || parts.put(kv[0].strip(), kv[1].strip()) != null)
        throw Category.invalid("Invalid variant choices.");
    }
    return String.join(
        " / ", parts.entrySet().stream().map(a -> a.getKey() + ": " + a.getValue()).toList());
  }
}
