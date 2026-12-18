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
  private final Products products;
  private final CatalogTree tree;
  private final MediaController media;

  CatalogController(Products products, CatalogTree tree, MediaController media) {
    this.products = products;
    this.tree = tree;
    this.media = media;
  }

  public record Edit(
      @NotBlank @Size(max = 120) String name,
      @NotNull Long categoryId,
      @NotBlank @Size(max = 500) String description,
      @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal price,
      @NotNull @Min(0) Integer stock,
      @NotBlank String imageKey,
      @NotEmpty @Size(max = 20) List<@NotBlank @Size(max = 40) String> gallery,
      @NotNull @Size(max = 24)
          Map<@NotBlank @Size(max = 48) String, @NotNull @Size(max = 160) String> specs,
      Long version) {}

  @GetMapping("/admin/products")
  public List<Product> all() {
    return products.findAll(Sort.by("id"));
  }

  @GetMapping("/products")
  public List<Product> list() {
    var visible = tree.visibleIds();
    return all().stream()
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
    var c = tree.require(e.categoryId);
    c.check(e.specs);
    if (!e.gallery.contains(e.imageKey) || new HashSet<>(e.gallery).size() != e.gallery.size())
      throw Category.invalid("Choose a primary image and remove duplicates.");
    for (String key : e.gallery) {
      if (key.equals(p.imageKey) || (p.gallery != null && p.gallery.contains(key))) continue;
      media.validate(key);
    }
    p.name = e.name.strip();
    p.category = c.name;
    p.categoryId = c.id;
    p.specs = e.specs;
    p.description = e.description.strip();
    p.price = e.price;
    p.stock = e.stock;
    p.imageKey = e.imageKey;
    p.gallery = e.gallery;
    return products.saveAndFlush(p);
  }
}
