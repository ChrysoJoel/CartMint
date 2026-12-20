package shop.cartmint.catalog;

import jakarta.validation.constraints.*;
import com.fasterxml.jackson.core.type.TypeReference;

public record Studio(boolean hero, @Size(max=60) String headline, @Size(max=36) String eyebrow,
    @Min(0) @Max(9999) int position, @Size(max=40) String poster,
    @Min(-180) @Max(180) int angle, @Min(50) @Max(200) Integer zoom,
    boolean rotate, boolean tint, boolean live) {
  public static class Column extends JsonColumn<Studio> {
    public Column(){super(new TypeReference<>(){});}
  }
}
