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
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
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
    properties.add("MEDIA_DIR", () -> "target/test-media");
    properties.add("CLOUDINARY_CLOUD_NAME", () -> "");
    properties.add("CLOUDINARY_API_KEY", () -> "");
    properties.add("CLOUDINARY_API_SECRET", () -> "");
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
    http.perform(get("/api/health"))
        .andExpect(status().isOk())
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
  void studioRecyclesEachPaidLineOnce(@Autowired org.springframework.jdbc.core.JdbcTemplate db)
      throws Exception {
    Product demo = product(1);
    demo.sku = "STUDIO-DEMO-01";
    products.saveAndFlush(demo);
    var other = account();
    var a = orders.checkout(buyer, cart(demo, 1)).order().id();
    var b = orders.checkout(other, cart(demo, 1)).order().id();
    var target = org.springframework.test.util.AopTestUtils.getUltimateTargetObject(orders);
    org.springframework.test.util.ReflectionTestUtils.setField(target, "demoStudioId", demo.id);
    try {
      orders.pay(buyer, a, Outcome.FAIL);
      assertThat(stock(demo)).isOne();
      assertThat(race(() -> attempt(buyer, a), () -> attempt(other, b))).containsOnly("PAID");
      assertThat(race(() -> attempt(buyer, a), () -> attempt(buyer, a))).containsOnly("PAID");
      assertThat(stock(demo)).isOne();
      fulfillment.advance(a, "CONFIRMED", "CANCELLED");
      assertThat(stock(demo)).isOne();
      assertThat(db.queryForObject(
          "SELECT COUNT(*) FROM activity WHERE subject=? AND operation='Stock'",
          Integer.class, "Product " + demo.id)).isEqualTo(4);
    } finally {
      org.springframework.test.util.ReflectionTestUtils.setField(target, "demoStudioId", 0L);
    }
    var ordinary = orders.checkout(buyer, cart(demo, 1)).order().id();
    orders.pay(buyer, ordinary, Outcome.SUCCESS);
    assertThat(stock(demo)).isZero();
    fulfillment.advance(b, "CONFIRMED", "CANCELLED");
    assertThat(stock(demo)).isZero();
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

  @Autowired com.fasterxml.jackson.databind.ObjectMapper json;

  private Category saveCategory(Category c, int expected) throws Exception {
    var result =
        http.perform(
                post("/api/admin/categories")
                    .with(user(buyer).roles("ADMIN"))
                    .with(csrf())
                    .contentType("application/json")
                    .content(json.writeValueAsBytes(c)))
            .andExpect(status().is(expected))
            .andReturn();
    return expected == 200
        ? json.readValue(result.getResponse().getContentAsByteArray(), Category.class)
        : null;
  }

  @Test
  void protectsTreeAndHidesArchivedBranches() throws Exception {
    var root = new Category();
    root.name = UUID.randomUUID().toString();
    var saved = saveCategory(root, 200);
    root.name = root.name.toUpperCase(Locale.ROOT);
    saveCategory(root, 400);
    var child = new Category();
    child.name = root.name;
    child.parentId = saved.id;
    child = saveCategory(child, 200);
    saved.parentId = child.id;
    saveCategory(saved, 400);
    saved.parentId = null;
    http.perform(
            delete("/api/admin/categories/" + saved.id + "?version=0")
                .with(user(buyer).roles("ADMIN"))
                .with(csrf()))
        .andExpect(status().isBadRequest());
    saved.archived = true;
    saveCategory(saved, 200);
    http.perform(get("/api/categories"))
        .andExpect(
            content()
                .string(
                    org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(child.name))));
    http.perform(
            delete("/api/admin/categories/" + child.id + "?version=0")
                .with(user(buyer).roles("ADMIN"))
                .with(csrf()))
        .andExpect(status().isOk());
  }

  @Test
  void rejectsUnauthorizedOrCorruptMediaAndCsrf() throws Exception {
    var bad =
        new org.springframework.mock.web.MockMultipartFile(
            "file", "x.jpg", "image/jpeg", "broken".getBytes());
    http.perform(multipart("/api/admin/media").file(bad).with(csrf()))
        .andExpect(status().isUnauthorized());
    http.perform(multipart("/api/admin/media").file(bad).with(user(buyer)).with(csrf()))
        .andExpect(status().isForbidden());
    http.perform(multipart("/api/admin/media").file(bad).with(user(buyer).roles("ADMIN")))
        .andExpect(status().isForbidden());
    http.perform(
            multipart("/api/admin/media").file(bad).with(user(buyer).roles("ADMIN")).with(csrf()))
        .andExpect(status().isBadRequest());
    http.perform(post("/api/admin/categories").with(user(buyer)).with(csrf()))
        .andExpect(status().isForbidden());
  }

  @Test
  void uploadAndValidateAttributesAndVersion() throws Exception {
    var c = new Category();
    c.name = UUID.randomUUID().toString();
    c.definitions =
        List.of(new Category.Attribute("Size", "select", "", true, true, List.of("S", "M")));
    c = saveCategory(c, 200);
    var file =
        new org.springframework.mock.web.MockMultipartFile(
            "file",
            "test.webp",
            "image/webp",
            java.nio.file.Files.readAllBytes(
                java.nio.file.Path.of("frontend/public/products/cup.webp")));
    var result =
        http.perform(
                multipart("/api/admin/media")
                    .file(file)
                    .with(user(buyer).roles("ADMIN"))
                    .with(csrf()))
            .andExpect(status().isOk())
            .andReturn();
    String key = json.readTree(result.getResponse().getContentAsString()).get("id").asText();
    http.perform(get("/api/media/" + key))
        .andExpect(status().isOk())
        .andExpect(content().contentType("image/jpeg"));
    var data =
        new HashMap<String, Object>(
            Map.of(
                "categoryId",
                c.id,
                "name",
                "Example",
                "price",
                9,
                "stock",
                1,
                "imageKey",
                key,
                "gallery",
                List.of(key),
                "description",
                "Test",
                "specs",
                Map.of("Size", "L")));
    http.perform(
            post("/api/admin/products")
                .with(user(buyer).roles("ADMIN"))
                .with(csrf())
                .contentType("application/json")
                .content(json.writeValueAsBytes(data)))
        .andExpect(status().isBadRequest());
    data.put("specs", Map.of("Size", "M"));
    var created =
        http.perform(
                post("/api/admin/products")
                    .with(user(buyer).roles("ADMIN"))
                    .with(csrf())
                    .contentType("application/json")
                    .content(json.writeValueAsBytes(data)))
            .andExpect(status().isCreated())
            .andReturn();
    long id = json.readTree(created.getResponse().getContentAsString()).get("id").asLong();
    data.put("version", 7);
    http.perform(
            put("/api/admin/products/" + id)
                .with(user(buyer).roles("ADMIN"))
                .with(csrf())
                .contentType("application/json")
                .content(json.writeValueAsBytes(data)))
        .andExpect(status().isConflict());
    http.perform(
            delete("/api/admin/categories/" + c.id + "?version=0")
                .with(user(buyer).roles("ADMIN"))
                .with(csrf()))
        .andExpect(status().isBadRequest());
    c.enabled = false;
    saveCategory(c, 200);
    http.perform(get("/api/products"))
        .andExpect(
            content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(key))));
  }

  @Test
  void movesProductsAtomically() throws Exception {
    Category c = new Category();
    c.name = UUID.randomUUID().toString();
    c = saveCategory(c, 200);
    var second = product(2);
    for (long version : List.of(5L, 0L)) {
      var data = Map.of("categoryId", c.id, "versions", Map.of(product.id, 0, second.id, version));
      http.perform(
              post("/api/admin/reassign")
                  .with(user(buyer).roles("ADMIN"))
                  .with(csrf())
                  .contentType("application/json")
                  .content(json.writeValueAsBytes(data)))
          .andExpect(status().is(version == 0 ? 200 : 409));
      assertThat(products.findById(product.id).orElseThrow().categoryId)
          .isEqualTo(version == 0 ? c.id : null);
    }
  }

  @Test
  void cleanupReclaimsOnlyUnreferencedFiles(
      @Autowired org.springframework.jdbc.core.JdbcTemplate db,
      @Autowired org.springframework.context.ApplicationContext context)
      throws Exception {
    var folder = java.nio.file.Files.createDirectories(java.nio.file.Path.of("target/test-media"));
    String used = UUID.randomUUID().toString(), unused = UUID.randomUUID().toString();
    for (String id : List.of(used, unused)) {
      java.nio.file.Files.createFile(folder.resolve(id));
      db.update(
          "INSERT INTO media(id,provider,ready,created_at) VALUES (?,'local',true,?)",
          id,
          java.sql.Timestamp.from(java.time.Instant.now().minus(java.time.Duration.ofDays(2))));
    }
    product.gallery = List.of(product.imageKey, used);
    products.saveAndFlush(product);
    org.springframework.test.util.ReflectionTestUtils.invokeMethod(
        context.getBean("mediaController"), "cleanup");
    assertThat(folder.resolve(used)).exists();
    assertThat(folder.resolve(unused)).doesNotExist();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM media WHERE id=?", Integer.class, unused))
        .isZero();
  }

  @Autowired shop.cartmint.orders.Fulfillment fulfillment;
  @Autowired shop.cartmint.admin.Reports reports;
  @Autowired shop.cartmint.catalog.StockService stockService;

  @Test
  void v5SchemaAndAdminPrivacy(@Autowired org.springframework.jdbc.core.JdbcTemplate db)
      throws Exception {
    assertThat(
            db.queryForObject(
                "select count(*) from flyway_schema_history where version='5' and success=true",
                Integer.class))
        .isOne();
    assertThat(db.queryForObject("select count(*) from products where sku is null", Integer.class))
        .isZero();
    product.cost = new BigDecimal("3.50");
    products.saveAndFlush(product);
    http.perform(get("/api/products")).andExpect(jsonPath("$[*].cost").doesNotExist());
    for (String route :
        List.of(
            "customers",
            "orders",
            "brands",
            "catalog",
            "stock",
            "catalog?sort=stock&minStock=1",
            "reports?from=2020-01-01&to=2020-01-02",
            "models",
            "media",
            "activity")) {
      http.perform(get("/api/admin/" + route).with(user(buyer))).andExpect(status().isForbidden());
      http.perform(get("/api/admin/" + route).with(user(buyer).roles("ADMIN")))
          .andExpect(status().isOk())
          .andExpect(
              content()
                  .string(
                      org.hamcrest.Matchers.not(
                          org.hamcrest.Matchers.containsString("password_hash"))));
    }
    http.perform(post("/api/admin/batch").with(user(buyer).roles("ADMIN")))
        .andExpect(status().isForbidden());
  }

  @Test
  void variantPurchaseSnapshotAndRace() throws Exception {
    var v = product(1);
    v.parentId = product.id;
    v.combination = "Size: XL";
    v.price = new BigDecimal("21.42");
    products.saveAndFlush(v);
    product.grouped = true;
    product.stock = 0;
    products.saveAndFlush(product);
    assertThatThrownBy(() -> orders.checkout(buyer, cart(product, 1)))
        .isInstanceOf(ResponseStatusException.class);
    String b = account();
    var first = orders.checkout(buyer, cart(v, 1));
    var second = orders.checkout(b, cart(v, 1));
    assertThat(first.order().total()).isEqualByComparingTo("21.42");
    assertThat(first.items().getFirst().choice()).isEqualTo("Size: XL");
    assertThat(
            race(() -> attempt(buyer, first.order().id()), () -> attempt(b, second.order().id())))
        .containsExactlyInAnyOrder("PAID", "409");
    assertThat(stock(v)).isZero();
  }

  @Test
  void paymentAndFulfillmentAreIndependent() {
    var day = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
    var from = day.minusDays(1);
    var to = day.plusDays(1);
    var prior = new BigDecimal(reports.overview(from, to).get("revenue").toString());
    long id = orders.checkout(buyer, cart(product, 2)).order().id();
    assertThatThrownBy(() -> fulfillment.advance(id, "PENDING", "DELIVERED"))
        .isInstanceOf(ResponseStatusException.class);
    orders.pay(buyer, id, Outcome.FAIL);
    assertThat(new BigDecimal(reports.overview(from, to).get("revenue").toString()))
        .isEqualByComparingTo(prior);
    orders.pay(buyer, id, Outcome.SUCCESS);
    assertThat(new BigDecimal(reports.overview(from, to).get("revenue").toString()))
        .isEqualByComparingTo(prior.add(new BigDecimal("39.90")));
    fulfillment.advance(id, "CONFIRMED", "PROCESSING");
    fulfillment.advance(id, "PROCESSING", "SHIPPED");
    fulfillment.advance(id, "SHIPPED", "DELIVERED");
    fulfillment.advance(id, "DELIVERED", "RETURNED");
    assertThatThrownBy(() -> fulfillment.advance(id, "DELIVERED", "RETURNED"))
        .isInstanceOf(ResponseStatusException.class);
    assertThat(stock(product)).isEqualTo(4);
    assertThat(orders.receipt(buyer, id).order().status()).isEqualTo("PAID");
  }

  @Test
  void pendingCancellationBlocksPayment() {
    long id = orders.checkout(buyer, cart(product, 2)).order().id();
    fulfillment.advance(id, "PENDING", "CANCELLED");
    assertThat(attempt(buyer, id)).isEqualTo("409");
    assertThat(stock(product)).isEqualTo(4);
  }

  @Test
  void staleConcurrentStockUpdatesFail() throws Exception {
    Supplier<String> adjust =
        () -> {
          try {
            stockService.apply(
                new StockService.Batch(Map.of(product.id, product.version), "ADJUST", -1, "Count"));
            return "ok";
          } catch (ResponseStatusException e) {
            return "stale";
          }
        };
    assertThat(race(adjust, adjust)).containsExactlyInAnyOrder("ok", "stale");
    assertThat(stock(product)).isEqualTo(3);
  }

  @Test
  void libraryRejectsReferencedDeletionAndAllowsUnusedRemoval() throws Exception {
    var admin = user(buyer).roles("ADMIN");
    var file =
        new org.springframework.mock.web.MockMultipartFile(
            "file",
            "studio.webp",
            "image/webp",
            java.nio.file.Files.readAllBytes(
                java.nio.file.Path.of("frontend/public/products/cup.webp")));
    var res =
        http.perform(multipart("/api/admin/library").file(file).with(admin).with(csrf()))
            .andExpect(status().isOk())
            .andReturn();
    String key = json.readTree(res.getResponse().getContentAsString()).get("id").asText();
    product.gallery = List.of("cup", key);
    products.saveAndFlush(product);
    http.perform(delete("/api/admin/media/" + key).with(admin).with(csrf()))
        .andExpect(status().isBadRequest());
    product = products.findById(product.id).orElseThrow();
    product.gallery = List.of("cup");
    products.saveAndFlush(product);
    http.perform(delete("/api/admin/media/" + key).with(admin).with(csrf()))
        .andExpect(status().isOk());
    http.perform(get("/api/media/" + key)).andExpect(status().isNotFound());
  }

  @Test
  void cancellingPaidOrderRestocksOnce() {
    long id = orders.checkout(buyer, cart(product, 3)).order().id();
    orders.pay(buyer, id, Outcome.SUCCESS);
    assertThat(stock(product)).isEqualTo(1);
    fulfillment.advance(id, "CONFIRMED", "CANCELLED");
    assertThatThrownBy(() -> fulfillment.advance(id, "CONFIRMED", "CANCELLED"))
        .isInstanceOf(ResponseStatusException.class);
    assertThat(stock(product)).isEqualTo(4);
  }
 @Test void discoverAndWish()throws Exception{
 http.perform(get("/api/discover?q=Test&size=1&min=1&sort=low")).andExpect(status().isOk()).andExpect(jsonPath("$.ids.length()").value(1));
 for(int i=0;i<2;i++)http.perform(put("/api/wishlist").with(user(buyer)).with(csrf()).contentType("application/json").content("["+product.id+"]")).andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
 http.perform(get("/api/wishlist").with(user(account()))).andExpect(jsonPath("$.length()").value(0));
 }
 @Test void couponInvoiceReviewAndRefund(@Autowired org.springframework.jdbc.core.JdbcTemplate db)throws Exception{
 String code="TEST"+System.nanoTime();
 db.update("INSERT INTO coupons VALUES(?,true,10,1,5,'2020-01-01','2099-01-01',1,1,NULL,NULL,true)",code);
 var c=new Checkout(UUID.randomUUID(),cart(product,1).items(),code,null);
 var receipt=orders.checkout(buyer,c);long id=receipt.order().id();
 assertThat(receipt.order().total()).isEqualByComparingTo("17.95");
 orders.pay(buyer,id,Outcome.SUCCESS);
 assertThatThrownBy(()->orders.checkout(buyer,new Checkout(UUID.randomUUID(),c.items(),code,null))).isInstanceOf(ResponseStatusException.class);
 http.perform(get("/api/orders/"+id+"/invoice").with(user(buyer))).andExpect(status().isOk()).andExpect(content().contentType("application/pdf"));
 http.perform(get("/api/orders/"+id+"/invoice").with(user(account()))).andExpect(status().is4xxClientError());
 http.perform(put("/api/reviews/"+product.id).with(user(buyer)).with(csrf()).contentType("application/json").content("{\"stars\":5,\"body\":\"Fixture\"}")).andExpect(status().isOk());
 String refund="{\"amount\":5,\"key\":\""+UUID.randomUUID()+"\"}";
 for(int i=0;i<2;i++)http.perform(post("/api/admin/orders/"+id+"/refund").with(user(buyer).roles("ADMIN")).with(csrf()).contentType("application/json").content(refund)).andExpect(status().isOk());
 assertThat(db.queryForObject("SELECT refunded FROM shop_orders WHERE id=?",BigDecimal.class,id)).isEqualByComparingTo("5");
 }
 @Test void addressIsolation()throws Exception{
 http.perform(post("/api/addresses").with(user(buyer)).with(csrf()).contentType("application/json").content("""
 {"recipient":"Fixture","phone":"9000000000","line1":"Example","city":"City","state":"State","pin":"600001"}
 """)).andExpect(status().isOk());
 http.perform(get("/api/addresses").with(user(account()))).andExpect(jsonPath("$.length()").value(0));
 http.perform(post("/api/razorpay/webhook").header("X-Razorpay-Signature","invalid").content("{}")).andExpect(status().isBadRequest());
 }

 @Test void mockedGateway(@Autowired org.springframework.jdbc.core.JdbcTemplate db)throws Exception{
 long id=orders.checkout(buyer,cart(product,1)).order().id();
 shop.cartmint.orders.PaymentFixture.exercise(db,orders,buyer,id,product.id);
 }
}
