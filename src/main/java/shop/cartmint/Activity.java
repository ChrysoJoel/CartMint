package shop.cartmint;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
public record Activity(JdbcTemplate db) {
  public void log(String operation, String subject, Object before, Object after, String reason) {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    String actor =
        auth != null
                && auth.getAuthorities().stream()
                    .anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"))
            ? auth.getName()
            : "Store";
    db.update(
        "INSERT INTO activity(id,actor,operation,subject,previous_value,new_value,reason)"
            + " VALUES(?,?,?,?,?,?,?)",
        UUID.randomUUID().toString(),
        actor,
        operation,
        subject,
        before == null ? null : before.toString(),
        after == null ? null : after.toString(),
        reason);
  }

  public void stock(long id, int before, int after, String reason) {
    if (before != after) log("Stock", "Product " + id, before, after, reason);
  }
}
