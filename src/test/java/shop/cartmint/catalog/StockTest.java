package shop.cartmint.catalog;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import shop.cartmint.Activity;

class StockTest {
  @Test
  void noMovementForRejectedAdjustment() {
    var products = mock(Products.class);
    var log = mock(org.springframework.jdbc.core.JdbcTemplate.class);
    var db = mock(org.springframework.jdbc.core.JdbcTemplate.class);
    when(db.queryForObject(anyString(),eq(Long.class))).thenReturn(1L);
    var service =
        new StockService(
            products,
            new CatalogTree(null,db),
            new Activity(log));
    var p = new Product();
    p.stock = 1;
    when(products.lock(1L)).thenReturn(Optional.of(p));
    assertThatThrownBy(
            () -> service.apply(new StockService.Batch(Map.of(1L, 0L), "ADJUST", -2, "Damage")))
        .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
    verifyNoInteractions(log);
  }

  @Test
  void canonicalAxes() {
    assertThat(CatalogController.canonical("Size: S / Color: Red"))
        .isEqualTo("Color: Red / Size: S");
    assertThatThrownBy(() -> CatalogController.canonical("Size: S / size: L"))
        .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
  }
}
