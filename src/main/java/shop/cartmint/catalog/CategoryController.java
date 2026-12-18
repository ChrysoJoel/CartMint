package shop.cartmint.catalog;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class CategoryController {
  private final Categories categories;
  private final CatalogTree tree;
  private final Products products;
  private final JdbcTemplate db;
  private final MediaController media;

  CategoryController(
      CatalogTree tree,
      Categories categories,
      Products products,
      JdbcTemplate db,
      MediaController media) {
    this.tree = tree;
    this.categories = categories;
    this.products = products;
    this.db = db;
    this.media = media;
  }

  @GetMapping("/admin/categories")
  List<Category> list() {
    return categories.findAll(Sort.by("positionIndex", "name"));
  }

  @GetMapping("/categories")
  List<Category> visible() {
    var ids = categories.visibleIds();
    return list().stream().filter(c -> ids.contains(c.id)).toList();
  }

  @PostMapping("/admin/categories")
  @Transactional
  Category save(@Valid @RequestBody Category input) {
    long next = tree.lock();
    input.name = input.name.strip();
    input.checkDefinitions();
    if (input.id == null) {
      input.id = next;
      input.version = null;
      db.update("UPDATE catalog_state SET next_id=next_id+1 WHERE id=1");
    } else if (!tree.require(input.id).version.equals(input.version)) throw conflict();
    for (Long parent = input.parentId; parent != null; parent = tree.require(parent).parentId)
      if (parent.equals(input.id)) throw Category.invalid("A category cannot contain itself.");
    for (Category c : categories.findAll())
      if (!c.id.equals(input.id)
          && Objects.equals(c.parentId, input.parentId)
          && c.name.equalsIgnoreCase(input.name))
        throw Category.invalid("A sibling with this name already exists.");
    media.validate(input.image);
    media.validate(input.banner);
    media.validate(input.icon);
    for (Product p : products.findByCategoryId(input.id)) {
      input.check(p.specs == null ? Map.of() : p.specs);
      p.category = input.name;
    }
    return categories.saveAndFlush(input);
  }

  @DeleteMapping("/admin/categories/{id}")
  @Transactional
  void delete(@PathVariable long id, @RequestParam long version) {
    tree.lock();
    Category c = tree.require(id);
    if (c.version != version) throw conflict();
    if (!products.findByCategoryId(id).isEmpty()
        || categories.findAll().stream().anyMatch(child -> Objects.equals(child.parentId, id)))
      throw Category.invalid("Move products and children before deleting this category.");
    categories.delete(c);
  }

  record Move(
      @NotNull Long categoryId, @NotEmpty @Size(max = 200) Map<Long, @NotNull Long> versions) {}

  @PostMapping("/admin/reassign")
  @Transactional
  void move(@Valid @RequestBody Move move) {
    tree.lock();
    Category target = tree.require(move.categoryId);
    for (var entry : new TreeMap<>(move.versions).entrySet()) {
      Product p = products.lock(entry.getKey()).orElseThrow(CategoryController::conflict);
      if (p.version != entry.getValue()) throw conflict();
      target.check(p.specs == null ? Map.of() : p.specs);
      p.categoryId = target.id;
      p.category = target.name;
    }
  }

  static ResponseStatusException conflict() {
    return new ResponseStatusException(
        HttpStatus.CONFLICT, "Catalog changed. Reload before editing.");
  }
}
