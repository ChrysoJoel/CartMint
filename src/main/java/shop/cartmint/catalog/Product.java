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

  public BigDecimal price;
  public int stock;
  @Version public long version;
}
