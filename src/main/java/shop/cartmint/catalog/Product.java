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

  @Convert(converter = JsonColumn.Gallery.class)
  public java.util.List<String> gallery;

  @Convert(converter = JsonColumn.Specs.class)
  public java.util.Map<String, String> specs;

  public BigDecimal price;
  public int stock;
  @Version public long version;
}
