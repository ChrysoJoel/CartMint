package shop.cartmint.catalog;

import jakarta.persistence.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@Entity
@Table(name = "categories")
public class Category {
  @Id public Long id;
  @Version public Long version;
  public Long parentId;

  @NotBlank
  @Size(max = 60)
  public String name;

  public int positionIndex;
  public boolean enabled = true, archived, featured;
  @Size(max = 36)
  public String image, banner, icon;

  @Size(max = 24)
  @Convert(converter = JsonColumn.Definitions.class)
  public List<@NotNull @Valid Attribute> definitions;

  public record Attribute(
      @NotBlank @Size(max = 48) String name,
      @NotNull @Pattern(regexp = "text|number|select|boolean|date") String type,
      @Size(max = 16) String unit,
      boolean required,
      boolean filterable,
      @NotNull @Size(max = 60) List<@NotBlank @Size(max = 80) String> options) {}

  static ResponseStatusException invalid(String detail) {
    return new ResponseStatusException(HttpStatus.BAD_REQUEST, detail);
  }

  void checkDefinitions() {
    var names = new HashSet<String>();
    if (definitions == null) return;
    for (var a : definitions) {
      if (!a.name.equals(a.name.strip())
          || !names.add(a.name.toLowerCase(Locale.ROOT))
          || Set.of("__proto__", "constructor", "prototype").contains(a.name))
        throw invalid("Use unique attribute names without outer spaces.");
      if (a.type.equals("select")
          && (a.options.isEmpty() || new HashSet<>(a.options).size() != a.options.size()))
        throw invalid("Provide distinct choices for " + a.name);
    }
  }

  void check(Map<String, String> specs) {
    var unknown = new HashSet<>(specs.keySet());
    if (definitions != null)
      for (var a : definitions) {
        unknown.remove(a.name);
        String v = specs.get(a.name);
        if (v == null || v.isBlank()) {
          if (a.required) throw invalid(a.name + " is required.");
          continue;
        }
        boolean valid =
            switch (a.type) {
              case "number" -> v.matches("-?[0-9]+([.][0-9]+)?");
              case "select" -> a.options.contains(v);
              case "boolean" -> Set.of("Yes", "No").contains(v);
              case "date" -> {
                try {
                  java.time.LocalDate.parse(v);
                  yield true;
                } catch (java.time.DateTimeException ex) {
                  yield false;
                }
              }
              default -> true;
            };
        if (!valid) throw invalid("Invalid value for " + a.name);
      }
    if (!unknown.isEmpty()) throw invalid("Remove attributes outside the category definition.");
  }
}
