package shop.cartmint;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import io.sentry.spring.boot.jakarta.SentryProperties;
import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Supplier;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.Environment;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.MySQLContainer;
import shop.cartmint.auth.*;
import shop.cartmint.catalog.*;
import shop.cartmint.orders.OrderService;
import shop.cartmint.orders.OrderService.*;

@SpringBootTest
@AutoConfigureMockMvc
class StoreIntegrationTest {
  @DynamicPropertySource
  static void database(DynamicPropertyRegistry properties) {
    String url = System.getenv("TEST_DB_URL");
    if (url != null) {
      properties.add("spring.datasource.url", () -> url);
      properties.add(
          "spring.datasource.username", () -> System.getenv().getOrDefault("TEST_DB_USER", "root"));
      properties.add(
          "spring.datasource.password", () -> System.getenv().getOrDefault("TEST_DB_PASSWORD", ""));
    } else {
      var mysql = new MySQLContainer<>("mysql:8.4");
      mysql.start();
      properties.add("spring.datasource.url", mysql::getJdbcUrl);
      properties.add("spring.datasource.username", mysql::getUsername);
      properties.add("spring.datasource.password", mysql::getPassword);
    }
  }

  @Autowired OrderService orders;
  @Autowired Accounts accounts;
  @Autowired Products products;
  @Autowired MockMvc http;
  String buyer;
  Product product;

  @Test
  void sentryPrivacyPropertiesBindToTheInstalledSdk(@Autowired Environment environment) {
    var options = Binder.get(environment).bind("sentry", SentryProperties.class).get();
    assertThat(options.isAttachServerName()).isFalse();
    assertThat(options.isSendDefaultPii()).isFalse();
    assertThat(options.getMaxBreadcrumbs()).isZero();
    assertThat(options.getLogs().isEnabled()).isFalse();
  }

  @Test
  void readinessIsPublicAndChecksTheMigratedCatalog() throws Exception {
    http.perform(get("/api/health")).andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"));
  }

  @BeforeEach
  void arrange() {
    buyer = account();
    product = product(4);
  }

  String account() {
    String email = UUID.randomUUID() + "@example.test";
    accounts.save(new Account(email, "unused", "CUSTOMER"));
    return email;
  }

  Product product(int stock) {
    Product p = new Product();
    p.name = "Test item";
    p.category = "Test";
    p.description = "Test fixture";
    p.imageKey = "cup";
    p.price = new BigDecimal("19.95");
    p.stock = stock;
    return products.save(p);
  }

  Checkout cart(Product p, int count) {
    return new Checkout(UUID.randomUUID(), List.of(new ItemRequest(p.id, count)));
  }

  int stock(Product p) {
    return products.findById(p.id).orElseThrow().stock;
  }

  @Test
  void repeatedCheckoutReturnsOriginalOrderAndRejectsChangedCart() {
    var cart = cart(product, 2);
    var first = orders.checkout(buyer, cart);
    assertThat(orders.checkout(buyer, cart).order().id()).isEqualTo(first.order().id());
    assertThat(first.order().total()).isEqualByComparingTo("39.90");
    assertThatThrownBy(
            () ->
                orders.checkout(
                    buyer,
                    new Checkout(cart.requestKey(), List.of(new ItemRequest(product.id, 1)))))
        .isInstanceOf(ResponseStatusException.class);
    assertThat(orders.history(buyer)).hasSize(1);
  }

  @Test
  void failedPaymentCanRetryWithoutDoubleDeduction() {
    long id = orders.checkout(buyer, cart(product, 2)).order().id();
    assertThat(orders.pay(buyer, id, Outcome.FAIL).order().status()).isEqualTo("PAYMENT_FAILED");
    assertThat(stock(product)).isEqualTo(4);
    assertThat(orders.pay(buyer, id, Outcome.SUCCESS).order().id()).isEqualTo(id);
    assertThat(orders.pay(buyer, id, Outcome.SUCCESS).order().status()).isEqualTo("PAID");
    assertThat(orders.pay(buyer, id, Outcome.FAIL).order().status()).isEqualTo("PAID");
    assertThat(stock(product)).isEqualTo(2);
  }

  @Test
  void failedMultiItemOrderRollsBackEarlierDeductions() {
    Product last = product(1);
    var cart =
        new Checkout(
            UUID.randomUUID(),
            List.of(new ItemRequest(product.id, 2), new ItemRequest(last.id, 1)));
    long id = orders.checkout(buyer, cart).order().id();
    String other = account();
    long competitor = orders.checkout(other, cart(last, 1)).order().id();
    orders.pay(other, competitor, Outcome.SUCCESS);
    assertThatThrownBy(() -> orders.pay(buyer, id, Outcome.SUCCESS))
        .isInstanceOf(ResponseStatusException.class);
    assertThat(stock(product)).isEqualTo(4);
    assertThat(orders.receipt(buyer, id).order().status()).isEqualTo("PENDING");
  }

  @Test
  void twoBuyersOneUnitOnlyOnePays() throws Exception {
    Product last = product(1);
    String other = account();
    long a = orders.checkout(buyer, cart(last, 1)).order().id(),
        b = orders.checkout(other, cart(last, 1)).order().id();
    var outcomes = race(() -> attempt(buyer, a), () -> attempt(other, b));
    assertThat(outcomes).containsExactlyInAnyOrder("PAID", "409");
    assertThat(stock(last)).isZero();
  }

  String attempt(String email, long id) {
    try {
      return orders.pay(email, id, Outcome.SUCCESS).order().status();
    } catch (ResponseStatusException ex) {
      return Integer.toString(ex.getStatusCode().value());
    }
  }

  @Test
  void simultaneousReplaysCreateOneOrderAndDeductOnce() throws Exception {
    var cart = cart(product, 1);
    var ids =
        race(
            () -> orders.checkout(buyer, cart).order().id(),
            () -> orders.checkout(buyer, cart).order().id());
    assertThat(ids.getFirst()).isEqualTo(ids.getLast());
    assertThat(race(() -> attempt(buyer, ids.getFirst()), () -> attempt(buyer, ids.getLast())))
        .containsOnly("PAID");
    assertThat(stock(product)).isEqualTo(3);
  }

  static <T> List<T> race(Supplier<T> a, Supplier<T> b) throws Exception {
    var barrier = new CyclicBarrier(2);
    try (var pool = Executors.newFixedThreadPool(2)) {
      Callable<T> first =
          () -> {
            barrier.await(5, TimeUnit.SECONDS);
            return a.get();
          };
      Callable<T> second =
          () -> {
            barrier.await(5, TimeUnit.SECONDS);
            return b.get();
          };
      var x = pool.submit(first);
      var y = pool.submit(second);
      return List.of(x.get(15, TimeUnit.SECONDS), y.get(15, TimeUnit.SECONDS));
    }
  }

  @Test
  void apiEnforcesOwnershipRolesAndCsrf() throws Exception {
    long id = orders.checkout(buyer, cart(product, 1)).order().id();
    String other = account();
    http.perform(get("/api/orders")).andExpect(status().isUnauthorized());
    http.perform(get("/api/orders/" + id).with(user(other))).andExpect(status().isNotFound());
    http.perform(
            post("/api/orders/" + id + "/payments")
                .with(user(other))
                .with(csrf())
                .contentType("application/json")
                .content("{\"outcome\":\"SUCCESS\"}"))
        .andExpect(status().isNotFound());
    http.perform(post("/api/admin/products").with(user(buyer)).with(csrf()))
        .andExpect(status().isForbidden());
    http.perform(post("/api/demo")).andExpect(status().isForbidden());
  }
}
