package shop.cartmint.catalog;

import jakarta.persistence.*;
import java.math.BigDecimal;

@Entity
@Table(name = "products")
public class Product {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  public Long id;

  public String name, category, description;

  @Column(name = "image_key")
  public String imageKey;

  public Long categoryId;
  public String modelId;
  @Convert(converter = Studio.Column.class) public Studio studio;

  @Convert(converter = JsonColumn.Gallery.class)
  public java.util.List<String> gallery;

  @Convert(converter = JsonColumn.Specs.class)
  public java.util.Map<String, String> specs;

  public BigDecimal price;
  public String sku, barcode, details, brandId, dimensions, combination;
  public BigDecimal originalPrice, weightGrams;
  @com.fasterxml.jackson.annotation.JsonIgnore public BigDecimal cost;
  public Long parentId;
  public Integer threshold;
  public String publication = "PUBLISHED";
  public boolean visible = true, enabled = true, featured, grouped;

  public boolean sellable() {
    return !grouped && visible && enabled && "PUBLISHED".equals(publication);
  }

  @PrePersist
  void identify() {
    if (sku == null) sku = "CM-" + java.util.UUID.randomUUID();
  }

  @org.hibernate.annotations.Formula(
      "(case when grouped then coalesce((select sum(v.stock) from products v where v.parent_id=id"
          + " and v.enabled=true),0) else stock end)")
  @com.fasterxml.jackson.annotation.JsonIgnore
  public Long availableUnits;
  @org.hibernate.annotations.Formula("(case when grouped then coalesce((select min(v.price) from products v where v.parent_id=id and v.enabled=true),price) else price end)")
  @com.fasterxml.jackson.annotation.JsonIgnore public BigDecimal displayPrice;
  @Column(name="specs",insertable=false,updatable=false) @com.fasterxml.jackson.annotation.JsonIgnore public String rawSpecs;

  public int stock;
  @Version public long version;
}
