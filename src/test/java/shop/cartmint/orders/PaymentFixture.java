package shop.cartmint.orders;
import java.util.*;
import java.security.Principal;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import org.springframework.jdbc.core.JdbcTemplate;
import com.fasterxml.jackson.databind.ObjectMapper;

public class PaymentFixture {
 public static void exercise(JdbcTemplate db,OrderService orders,String buyer,long id,long sku)throws Exception{
 var json=new ObjectMapper();
 var key=UUID.randomUUID().toString();
 var provider=spy(new Razorpay("rzp_test_fixture",key,key,"RAZORPAY_TEST"));
 var service=new Payments(db,provider,new Coupons(db),orders);
 Principal principal=()->buyer;
 db.update("UPDATE shop_orders SET mode_name='RAZORPAY_TEST' WHERE id=?",id);
 String ref="order_"+id;
 doReturn(json.valueToTree(Map.of("id",ref,"amount",1995,"currency","INR"))).when(provider).call(eq("/orders"),any(),isNull());
 assertEquals(ref,service.begin(principal,id).get("order_id"));
 service.begin(principal,id);
 verify(provider,times(1)).call(eq("/orders"),any(),isNull());
 assertEquals(3,db.queryForObject("SELECT stock FROM products WHERE id=?",Integer.class,sku));
 db.update("UPDATE shop_orders SET held_until='2021-01-01' WHERE id=?",id);
 service.expire();service.expire();
 assertEquals(4,db.queryForObject("SELECT stock FROM products WHERE id=?",Integer.class,sku));
 service.begin(principal,id);
 String payment="pay_"+id;
 var capture=json.valueToTree(Map.of("id",payment,"amount",1995,"order_id",ref,"currency","INR","captured",true,"status","captured"));
 doReturn(capture).when(provider).call("/payments/"+payment,null,null);
 doReturn(json.valueToTree(Map.of("items",List.of(capture)))).when(provider).call("/orders/"+ref+"/payments",null,null);
 service.sync(principal,id);
 var body=json.writeValueAsBytes(Map.of("payload",Map.of("payment",Map.of("entity",capture))));
 var mac=javax.crypto.Mac.getInstance("HmacSHA256");mac.init(new javax.crypto.spec.SecretKeySpec(key.getBytes(),"HmacSHA256"));
 String sig=HexFormat.of().formatHex(mac.doFinal(body));
 service.hook(body,sig);service.hook(body,sig);
 assertEquals(1,db.queryForObject("SELECT count(*) FROM payment_events WHERE id=?",Integer.class,sig));
 assertEquals(3,db.queryForObject("SELECT stock FROM products WHERE id=?",Integer.class,sku));
 assertEquals("PAID",orders.receipt(buyer,id).order().status());
 }
}
