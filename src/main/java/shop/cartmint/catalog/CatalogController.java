package shop.cartmint.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class CatalogController {
  private final Products products;

  public CatalogController(Products products) {
    this.products = products;
  }

  public record Edit(
      @NotBlank @Size(max = 120) String name,
      @NotBlank @Size(max = 60) String category,
      @NotBlank @Size(max = 500) String description,
      @NotNull @Positive @Digits(integer = 10, fraction = 2) BigDecimal price,
      @NotNull @Min(0) Integer stock,
      @NotBlank @Pattern(regexp = "notebooks|lamp|tote|cup|pens|flask") String imageKey,
      Long version) {}

  @GetMapping("/products")
  public List<Product> list() {
    return products.findAll(Sort.by("id"));
  }

  @PostMapping("/admin/products")
  @ResponseStatus(HttpStatus.CREATED)
  public Product create(@Valid @RequestBody Edit edit) {
    return apply(new Product(), edit);
  }

  @PutMapping("/admin/products/{id}")
  @Transactional
  public Product update(@PathVariable long id, @Valid @RequestBody Edit edit) {
    Product product =
        products
            .lock(id)
            .orElseThrow(
                () -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
    if (edit.version() == null || edit.version() != product.version)
      throw new ResponseStatusException(
          HttpStatus.CONFLICT, "Product changed. Reload inventory before editing.");
    return apply(product, edit);
  }

  private Product apply(Product p, Edit edit) {
    p.name = edit.name().strip();
    p.category = edit.category().strip();
    p.description = edit.description().strip();
    p.price = edit.price();
    p.stock = edit.stock();
    p.imageKey = edit.imageKey();
    return products.saveAndFlush(p);
  }
}
