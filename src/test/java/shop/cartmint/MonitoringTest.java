package shop.cartmint;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import io.sentry.*;
import io.sentry.protocol.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.jdbc.core.*;

class MonitoringTest {
  private final Monitoring filters = new Monitoring();

  @Test
  void outageResponseContainsNoDatabaseDetails() {
    JdbcTemplate db = mock(JdbcTemplate.class);
    doThrow(new DataAccessResourceFailureException("private diagnostic"))
        .when(db).query(anyString(), any(PreparedStatementSetter.class), any(RowCallbackHandler.class));
    var response = new Readiness(db).health();
    assertThat(response.getStatusCode().value()).isEqualTo(503);
    assertThat(response.getBody()).isEqualTo(Map.of("status", "DOWN"));
  }

  @Test
  void stripsSensitiveFieldsAndNestedExceptionMessages() {
    var event = new SentryEvent();
    event.setUser(new User());
    event.setRequest(new Request());
    event.setServerName("private");
    event.setTransaction("private");
    event.setTag("identity", "private");
    event.setExtra("detail", "private");
    event.setMessage(new Message());
    event.addBreadcrumb(new Breadcrumb("private"));
    event.getContexts().put("profile", "private");
    var cause = new SentryException();
    var error = new SentryException();
    cause.setValue("private");
    error.setValue("private");
    event.setExceptions(List.of(error, cause));
    var filtered = filters.filterErrors().execute(event, new Hint());
    assertThat(filtered.getExceptions()).extracting(SentryException::getValue)
        .containsExactly("[redacted]", "[redacted]");
    assertThat(filtered.getRequest()).isNull();
    assertThat(filtered.getMessage()).isNull();
    assertThat(filtered.getUser()).isNull();
    assertThat(filtered.getServerName()).isNull();
    assertThat(filtered.getTransaction()).isNull();
    assertThat(filtered.getTags()).isNullOrEmpty();
    assertThat(filtered.getExtras()).isNullOrEmpty();
    assertThat(filtered.getBreadcrumbs()).isNullOrEmpty();
    assertThat(filtered.getContexts().get("profile")).isNull();
  }

  @Test
  void dropsUnstructuredMessages() {
    assertThat(filters.filterErrors().execute(new SentryEvent(), new Hint())).isNull();
  }

  @Test
  void exportsOnlyAggregatePublicTimings() {
    for (String name : List.of("GET /api/products", "GET /api/health", "GET /api/orders/1")) {
      var tx = new SentryTransaction(name, 1d, 2d, new ArrayList<>(),
          new HashMap<>(), new TransactionInfo("route"));
      tx.setUser(new User());
      tx.setRequest(new Request());
      var result = filters.filterTransactions().execute(tx, new Hint());
      if (name.contains("orders")) {
        assertThat(result).isNull();
      } else {
        assertThat(result.getSpans()).isEmpty();
        assertThat(result.getUser()).isNull();
        assertThat(result.getRequest()).isNull();
      }
    }
  }
}
