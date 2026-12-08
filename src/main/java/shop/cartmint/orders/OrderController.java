package shop.cartmint.orders;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.security.Principal;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/orders")
public class OrderController {
  private final OrderService orders;

  public OrderController(OrderService orders) {
    this.orders = orders;
  }

  public record Payment(@NotNull OrderService.Outcome outcome) {}

  @PostMapping
  public OrderService.Receipt checkout(
      Principal user, @Valid @RequestBody OrderService.Checkout request) {
    return orders.checkout(user.getName(), request);
  }

  @GetMapping
  public List<OrderService.Summary> list(Principal user) {
    return orders.history(user.getName());
  }

  @GetMapping("/{id}")
  public OrderService.Receipt detail(Principal user, @PathVariable long id) {
    return orders.receipt(user.getName(), id);
  }

  @PostMapping("/{id}/payments")
  public OrderService.Receipt pay(
      Principal user, @PathVariable long id, @Valid @RequestBody Payment payment) {
    return orders.pay(user.getName(), id, payment.outcome());
  }
}
