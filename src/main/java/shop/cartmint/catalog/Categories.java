package shop.cartmint.catalog;

import java.util.*;
import org.springframework.data.jpa.repository.JpaRepository;

public interface Categories extends JpaRepository<Category, Long> {
  default Set<Long> visibleIds() {
    var children = new HashMap<Long, List<Long>>();
    for (var c : findAll())
      if (c.enabled && !c.archived)
        children.computeIfAbsent(c.parentId, k -> new ArrayList<>()).add(c.id);
    var visible = new HashSet<Long>();
    var queue = new ArrayDeque<>(children.getOrDefault(null, List.of()));
    while (!queue.isEmpty()) {
      var id = queue.remove();
      if (visible.add(id)) queue.addAll(children.getOrDefault(id, List.of()));
    }
    return visible;
  }
}
