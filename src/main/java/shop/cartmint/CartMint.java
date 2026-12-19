package shop.cartmint;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling
public class CartMint {
  public static void main(String[] args) {
    SpringApplication.run(CartMint.class, args);
  }
}
