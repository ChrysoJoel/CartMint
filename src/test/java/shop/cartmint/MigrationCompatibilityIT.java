package shop.cartmint;

import static org.assertj.core.api.Assertions.*;

import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

// Explicit invocation only. Each case creates a new database on a disposable loopback server.
class MigrationCompatibilityIT {
  @ParameterizedTest
  @ValueSource(ints = {0, 3, 7, 8})
  void upgrade(int from) {
    String engine = System.getenv("MIGRATION_ENGINE");
    assertThat(engine).isIn("mysql", "postgresql", "tidb");
    boolean tidb = "tidb".equals(engine);
    boolean pg = "postgresql".equals(engine);
    String host = "jdbc:" + (pg ? "postgresql" : "mysql") + "://127.0.0.1:"
        + Integer.parseInt(System.getenv("MIGRATION_PORT")) + "/";
    String options = pg ? "" : "?sslMode=DISABLED&allowPublicKeyRetrieval=true";
    String user = System.getenv("MIGRATION_USER"), password = System.getenv("MIGRATION_PASSWORD");
    String name = "cm_" + UUID.randomUUID().toString().replace("-", "");
    new JdbcTemplate(new DriverManagerDataSource(host + (pg ? "postgres" : "mysql") + options,
        user, password)).execute("CREATE DATABASE " + name);
    var source = new DriverManagerDataSource(host + name + options, user, password);
    var db = new JdbcTemplate(source);
    String vendor = pg ? "classpath:db/postgresql" : "classpath:db/mysql";
    String shared = "classpath:db/migration";
    if (from > 0) {
      // TiDB cannot execute the original inline UNIQUE DDL, even to build a fixture.
      String fixture = tidb ? "classpath:db/v7-portable" : "classpath:db/v7-legacy";
      Flyway.configure().dataSource(source).locations(vendor, shared, fixture)
          .target(Integer.toString(from)).load().migrate();
      db.update("INSERT INTO accounts(email,password_hash,role) VALUES ('fixture@example.invalid','disabled','CUSTOMER')");
      db.update("INSERT INTO shop_orders(account_id,request_key,cart_signature,status,total) SELECT id,'a','a','PAID',349 FROM accounts");
      db.update("INSERT INTO order_items(order_id,product_id,name,price,quantity) SELECT o.id,p.id,p.name,p.price,1 FROM products p CROSS JOIN shop_orders o WHERE p.name='Field Notes Trio'");
    }
    var config = Flyway.configure().dataSource(source).locations(vendor, shared);
    new CommerceMigration(source).customize(config);
    config.load().migrate();
    var restart = Flyway.configure().dataSource(source).locations(vendor, shared);
    new CommerceMigration(source).customize(restart);
    assertThat(restart.load().migrate().migrationsExecuted).isZero();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM flyway_schema_history WHERE success=true AND version='8'", Integer.class)).isOne();
    if (from > 0) {
      assertThat(db.queryForObject("SELECT COUNT(*) FROM order_items i JOIN shop_orders o ON o.id=i.order_id JOIN products p ON p.id=i.product_id WHERE o.status='PAID' AND o.total=349 AND i.quantity=1 AND i.demo_replenished=false", Integer.class)).isOne();
    }
    if (from >= 7) {
      assertThat(db.queryForObject("SELECT checksum FROM flyway_schema_history WHERE version='7'", Integer.class)).isEqualTo(tidb ? -1528393408 : 1976977207);
    }
    if (from == 3) {
      for (String column : new String[]{"provider_order", "payment_ref"}) {
        db.update("UPDATE shop_orders SET " + column + "='sample'");
        assertThatThrownBy(() -> db.update("INSERT INTO shop_orders(account_id,request_key,cart_signature,status,total," + column + ") SELECT id,'b','b','PAID',349,'sample' FROM accounts"))
            .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
      }
      // Negative control confined to the unique disposable fixture.
      db.update("UPDATE flyway_schema_history SET checksum=123 WHERE version='7'");
      var mismatch = Flyway.configure().dataSource(source).locations(vendor, shared);
      new CommerceMigration(source).customize(mismatch);
      assertThatThrownBy(() -> mismatch.load().migrate()).isInstanceOf(FlywayValidateException.class);
    }
  }
}
