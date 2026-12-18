package shop.cartmint.orders;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import com.fasterxml.jackson.databind.ObjectMapper;
class GatewayTest {
 @Test void signatures()throws Exception{
 String key=UUID.randomUUID().toString();
 byte[] raw="order_a|pay_a".getBytes();
 var mac=javax.crypto.Mac.getInstance("HmacSHA256");
 mac.init(new javax.crypto.spec.SecretKeySpec(key.getBytes(),"HmacSHA256"));
 var sig=HexFormat.of().formatHex(mac.doFinal(raw));
 Razorpay.verify(key,raw,sig);
 assertThrows(RuntimeException.class,()->Razorpay.verify(key,"changed".getBytes(),sig));
 assertThrows(RuntimeException.class,()->new Razorpay("rzp_live_example",key,key,"RAZORPAY_TEST"));
 }
 @Test void capture()throws Exception{
 var json=new ObjectMapper();var db=mock(JdbcTemplate.class);var provider=mock(Razorpay.class);
 var payments=new Payments(db,provider,null,null);
 var o=new HashMap<String,Object>();o.put("provider_order","order_a");o.put("total",new BigDecimal("10.21"));o.put("held_until",new Date());o.put("fulfillment","PENDING");
 var result=json.readTree("""
 {"id":"pay_a","order_id":"order_a","status":"captured","captured":true,"amount":1021,"currency":"INR"}
 """);
 when(provider.call("/payments/pay_a",null,null)).thenReturn(result);
 payments.confirm(3,o,"pay_a");
 verify(db).update(startsWith("UPDATE shop_orders SET payment_ref"),eq("pay_a"),eq("CONFIRMED"),eq(3L));
 o.put("payment_ref","pay_a");payments.confirm(3,o,"pay_a");
 verify(provider,times(1)).call("/payments/pay_a",null,null);
 o.remove("payment_ref");o.put("total",BigDecimal.ONE);
 assertThrows(RuntimeException.class,()->payments.confirm(3,o,"pay_a"));
 }
}
