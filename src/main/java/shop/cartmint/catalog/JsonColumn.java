package shop.cartmint.catalog;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.AttributeConverter;
import java.util.*;

abstract class JsonColumn<T> implements AttributeConverter<T, String> {
  private static final ObjectMapper JSON = new ObjectMapper();
  private final TypeReference<T> type;

  JsonColumn(TypeReference<T> type) {
    this.type = type;
  }

  public String convertToDatabaseColumn(T value) {
    try {
      return value == null ? null : JSON.writeValueAsString(value);
    } catch (Exception ex) {
      throw new IllegalArgumentException(ex);
    }
  }

  public T convertToEntityAttribute(String value) {
    try {
      return value == null ? null : JSON.readValue(value, type);
    } catch (Exception ex) {
      throw new IllegalStateException(ex);
    }
  }

  public static class Gallery extends JsonColumn<List<String>> {
    public Gallery() {
      super(new TypeReference<>() {});
    }
  }

  public static class Specs extends JsonColumn<Map<String, String>> {
    public Specs() {
      super(new TypeReference<>() {});
    }
  }

  public static class Definitions extends JsonColumn<List<Category.Attribute>> {
    public Definitions() {
      super(new TypeReference<>() {});
    }
  }
}
