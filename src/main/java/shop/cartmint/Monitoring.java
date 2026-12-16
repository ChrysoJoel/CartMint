package shop.cartmint;

import io.sentry.SentryBaseEvent;
import io.sentry.SentryOptions;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class Monitoring {
  private static void minimize(SentryBaseEvent event) {
    event.setRequest(null);
    event.setUser(null);
    event.setServerName(null);
    event.setBreadcrumbs(null);
    event.setExtras(null);
    event.setTags(null);
    var trace = event.getContexts().getTrace();
    event.getContexts().clear();
    if (trace != null) {
      trace.getData().clear();
      trace.setDescription(null);
      event.getContexts().setTrace(trace);
    }
  }

  @Bean
  SentryOptions.BeforeSendCallback filterErrors() {
    return (event, hint) -> {
      minimize(event);
      event.setMessage(null);
      event.setTransaction(null);
      event.setThreads(null);
      if (event.getExceptions() == null) return null;
      for (var error : event.getExceptions()) {
        error.setValue("[redacted]");
      }
      return event;
    };
  }

  @Bean
  SentryOptions.BeforeSendTransactionCallback filterTransactions() {
    return (event, hint) -> {
      // Only keep aggregate timing for fixed, public endpoints.
      if (event.getTransaction() == null || !java.util.Set.of("GET /api/products", "GET /api/health")
          .contains(event.getTransaction())) return null;
      minimize(event);
      event.getSpans().clear();
      return event;
    };
  }
}
