package shop.cartmint;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import org.junit.jupiter.api.Test;
import shop.cartmint.orders.*;

class CheckoutUnitTest {
  @Test
  void controllerUsesAuthenticatedCustomerForHistory() {
    OrderService service = mock(OrderService.class);
    var controller = new OrderController(service);
    controller.list(() -> "buyer@example.test");
    verify(service).history("buyer@example.test");
  }
}
