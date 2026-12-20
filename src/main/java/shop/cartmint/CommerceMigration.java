package shop.cartmint;

import java.sql.SQLException;
import java.util.Arrays;
import javax.sql.DataSource;
import org.flywaydb.core.api.Location;
import org.flywaydb.core.api.configuration.FluentConfiguration;
import org.springframework.boot.autoconfigure.flyway.FlywayConfigurationCustomizer;
import org.springframework.stereotype.Component;

@Component
final class CommerceMigration implements FlywayConfigurationCustomizer {
  // Flyway checksum of V7__commerce.sql shipped in 8860b32.
  private static final int LEGACY_CHECKSUM = 1976977207;
  private final DataSource source;

  CommerceMigration(DataSource source) {
    this.source = source;
  }

  @Override
  public void customize(FluentConfiguration config) {
    var existing = config.getLocations();
    var locations = Arrays.copyOf(existing, existing.length + 1);
    locations[existing.length] = new Location(
        hasLegacyV7() ? "classpath:db/v7-legacy" : "classpath:db/v7-portable");
    config.locations(locations);
  }

  // Read only. Flyway still validates the selected SQL and every other migration.
  private boolean hasLegacyV7() {
    try (var connection = source.getConnection(); var statement = connection.createStatement()) {
      String schema = connection.getMetaData().getDatabaseProductName().equals("PostgreSQL")
          ? "current_schema()" : "database()";
      try (var tables = statement.executeQuery(
          "SELECT 1 FROM information_schema.tables WHERE table_schema=" + schema
              + " AND table_name='flyway_schema_history'")) {
        if (!tables.next()) return false;
      }
      try (var rows = statement.executeQuery(
          "SELECT checksum FROM flyway_schema_history WHERE version='7' AND success=true")) {
        return rows.next() && rows.getInt(1) == LEGACY_CHECKSUM;
      }
    } catch (SQLException e) {
      throw new IllegalStateException("Cannot determine CartMint V7 history", e);
    }
  }
}
