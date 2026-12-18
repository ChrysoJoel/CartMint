package shop.cartmint.catalog;

import jakarta.persistence.criteria.Predicate;
import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.data.domain.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin")
class ProductSearch {
  private final Products products;
  private final StockService stock;

  ProductSearch(Products products, StockService stock) {
    this.products = products;
    this.stock = stock;
  }

  @PostMapping("/batch")
  void batch(@RequestBody @Valid StockService.Batch batch) {
    stock.apply(batch);
  }

  @GetMapping("/catalog")
  Map<String, Object> search(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(required = false) String brand,
      @RequestParam(required = false) Long category,
      @RequestParam(required = false) String state,
      @RequestParam(required = false) BigDecimal minPrice,
      @RequestParam(required = false) BigDecimal maxPrice,
      @RequestParam(required = false) Integer minStock,
      @RequestParam(required = false) Integer maxStock,
      @RequestParam(defaultValue = "id") String sort,
      @RequestParam(defaultValue = "false") boolean desc,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    var order =
        Sort.by(
                desc ? Sort.Direction.DESC : Sort.Direction.ASC,
                Set.of("price", "stock", "name", "id", "sku").contains(sort)
                    ? (sort.equals("stock") ? "availableUnits" : sort)
                    : "id")
            .and(Sort.by("id"));
    var result =
        products.findAll(
            (root, query, cb) -> {
              List<Predicate> filters = new ArrayList<>();
              filters.add(cb.isNull(root.get("parentId")));
              String pattern = "%" + q.toLowerCase(Locale.ROOT) + "%";
              filters.add(
                  cb.or(
                      cb.like(cb.lower(root.get("name")), pattern),
                      cb.like(cb.lower(root.get("sku")), pattern)));
              if (category != null) filters.add(cb.equal(root.get("categoryId"), category));
              if (brand != null && !brand.isBlank())
                filters.add(cb.equal(root.get("brandId"), brand));
              if (state != null && !state.isBlank())
                filters.add(cb.equal(root.get("publication"), state));
              if (minPrice != null) filters.add(cb.ge(root.get("price"), minPrice));
              if (maxPrice != null) filters.add(cb.le(root.get("price"), maxPrice));
              if (minStock != null) filters.add(cb.ge(root.get("availableUnits"), minStock));
              if (maxStock != null) filters.add(cb.le(root.get("availableUnits"), maxStock));
              return cb.and(filters.toArray(Predicate[]::new));
            },
            PageRequest.of(Math.max(0, page), Math.clamp(size, 1, 100), order));
    var costs = new HashMap<Long, BigDecimal>();
    for (var p : result) if (p.cost != null) costs.put(p.id, p.cost);
    return Map.of(
        "items",
        result.getContent(),
        "total",
        result.getTotalElements(),
        "costs",
        costs,
        "variants",
        products.findByParentIdIn(result.getContent().stream().map(p -> p.id).toList()));
  }
}
