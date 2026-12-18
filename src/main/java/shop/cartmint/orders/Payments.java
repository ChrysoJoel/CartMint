package shop.cartmint.orders;
import java.util.*;
import java.math.BigDecimal;
import java.security.Principal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.scheduling.annotation.*;
import com.fasterxml.jackson.databind.*;
import static shop.cartmint.orders.CustomerTools.bad;
import static shop.cartmint.orders.Razorpay.*;

@RestController
@RequestMapping("/api")
@EnableScheduling
@Transactional
class Payments {
 final JdbcTemplate db;final Razorpay gateway;final Coupons coupons;final OrderService orders;
 Payments(JdbcTemplate db,Razorpay gateway,Coupons coupons,OrderService orders){this.db=db;this.gateway=gateway;this.coupons=coupons;this.orders=orders;}
 Map<String,Object> lock(long id){return db.queryForList("SELECT * FROM shop_orders WHERE id=? FOR UPDATE",id).stream().findFirst().orElseThrow(()->bad("Unknown order"));}
 void event(long id,String kind){db.update("INSERT INTO payment_events(id,order_id,kind) VALUES(?,?,?)",UUID.randomUUID().toString(),id,kind);}
 void release(long id){
  if(db.update("UPDATE shop_orders SET held_until=NULL WHERE id=? AND held_until IS NOT NULL",id)==0)return;
  for(var l:lines(id))db.update("UPDATE products SET stock=stock+?,version=version+1 WHERE id=?",l.get("quantity"),l.get("product_id"));
  event(id,"RELEASED");
 }
 List<Map<String,Object>> lines(long id){return db.queryForList("SELECT product_id,quantity FROM order_items WHERE order_id=? ORDER BY product_id",id);}
 @Scheduled(fixedDelay=60000)
 public void expire(){for(long id:db.queryForList("SELECT id FROM shop_orders WHERE held_until<=CURRENT_TIMESTAMP ORDER BY id LIMIT 100",Long.class)){lock(id);if(!db.queryForList("SELECT id FROM shop_orders WHERE id=? AND held_until<=CURRENT_TIMESTAMP",id).isEmpty())release(id);}}
 @PostMapping("/orders/{id}/gateway")
 Map<String,Object> begin(Principal p,@PathVariable long id){
  var o=lock(id);orders.receipt(p.getName(),id);
  if(!"RAZORPAY_TEST".equals(o.get("mode_name"))||!"PENDING".equals(o.get("fulfillment"))||o.get("payment_ref")!=null)throw bad("Order closed");
  if(o.get("held_until")==null){
   coupons.redeem(id);
   for(var l:lines(id))if(db.update("UPDATE products SET stock=stock-?,version=version+1 WHERE id=? AND stock>=? AND enabled=true AND visible=true AND publication='PUBLISHED'",l.get("quantity"),l.get("product_id"),l.get("quantity"))!=1)throw bad("Stock unavailable");
   db.update("UPDATE shop_orders SET held_until=? WHERE id=?",java.sql.Timestamp.from(java.time.Instant.now().plusSeconds(900)),id);
  }
  long amount=paise((BigDecimal)o.get("total"));
  String ref=(String)o.get("provider_order");
  if(ref==null){
   var result=gateway.call("/orders",Map.of("amount",amount,"currency","INR","receipt","cm-"+id),null);
   ref=result.path("id").asText();
   if(!ref.matches("order_[A-Za-z0-9]+")||result.path("amount").asLong()!=amount||!"INR".equals(result.path("currency").asText()))throw bad("Invalid provider order");
   db.update("UPDATE shop_orders SET provider_order=? WHERE id=?",ref,id);
  }
  event(id,"TEST_CHECKOUT");
  return Map.of("key",gateway.key,"amount",amount,"order_id",ref,"currency","INR");
 }
 record Proof(String payment,String signature){}
 @PostMapping("/orders/{id}/verify")
 void verifyPayment(Principal p,@PathVariable long id,@RequestBody Proof proof){
  var o=lock(id);orders.receipt(p.getName(),id);
  verify(gateway.secret,(o.get("provider_order")+"|"+proof.payment).getBytes(java.nio.charset.StandardCharsets.UTF_8),proof.signature);
  confirm(id,o,proof.payment);
 }
 void confirm(long id,Map<String,Object> o,String payment){
  if(payment==null||!payment.matches("pay_[A-Za-z0-9]+")||o.get("provider_order")==null)throw bad("Invalid payment");
  if(payment.equals(o.get("payment_ref")))return;
  var r=gateway.call("/payments/"+payment,null,null);
  if(!payment.equals(r.path("id").asText())||!o.get("provider_order").equals(r.path("order_id").asText())||!"INR".equals(r.path("currency").asText())||paise((BigDecimal)o.get("total"))!=r.path("amount").asLong())throw bad("Payment mismatch");
  if(!"captured".equals(r.path("status").asText())||!r.path("captured").asBoolean()){
   if("failed".equals(r.path("status").asText())&&o.get("payment_ref")==null){
    db.update("UPDATE shop_orders SET status='PAYMENT_FAILED' WHERE id=?",id);event(id,"TEST_FAILED");
   }
   return;
  }
  if(o.get("payment_ref")!=null){event(id,"CHECK_EXTRA_CAPTURE");return;}
  boolean held=o.get("held_until")!=null&&"PENDING".equals(o.get("fulfillment"));
  db.update("UPDATE shop_orders SET payment_ref=?,paid_at=CURRENT_TIMESTAMP,status='PAID',fulfillment=?,held_until=NULL WHERE id=?",payment,held?"CONFIRMED":"REVIEW",id);
  event(id,held?"TEST_CAPTURED":"LATE_CAPTURE_REFUND_REQUIRED");
 }
 @PostMapping("/orders/{id}/reconcile")
 void sync(Principal p,@PathVariable long id){
  var o=lock(id);orders.receipt(p.getName(),id);
  if(o.get("provider_order")==null||o.get("payment_ref")!=null)return;
  for(var item:gateway.call("/orders/"+o.get("provider_order")+"/payments",null,null).path("items"))
   if("captured".equals(item.path("status").asText())){confirm(id,o,item.path("id").asText());break;}
 }
 @PostMapping("/razorpay/webhook")
 void hook(@RequestBody byte[] data,@RequestHeader("X-Razorpay-Signature") String sig)throws Exception{
  verify(gateway.webhook,data,sig);
  var root=new ObjectMapper().readTree(data);
  String ref=root.at("/payload/payment/entity/order_id").asText();
  var ids=db.queryForList("SELECT id FROM shop_orders WHERE provider_order=?",Long.class,ref);
  if(ids.isEmpty())return;
  long id=ids.getFirst();var o=lock(id);
  if(!db.queryForList("SELECT id FROM payment_events WHERE id=? FOR UPDATE",sig).isEmpty())return;
  confirm(id,o,root.at("/payload/payment/entity/id").asText());
  db.update("INSERT INTO payment_events(id,order_id,kind) VALUES(?,?,'WEBHOOK')",sig,id);
 }
 record Refund(UUID key,BigDecimal amount){}
 @PostMapping("/admin/orders/{id}/refund")
 void refund(@PathVariable long id,@RequestBody Refund request){
  var o=lock(id);
  if(!"PAID".equals(o.get("status"))||request.key==null||request.amount==null||request.amount.signum()<=0||request.amount.scale()>2)throw bad("Invalid refund");
  var key=request.key.toString();
  if(!db.queryForList("SELECT id FROM refunds WHERE id=?",key).isEmpty())return;
  if(db.queryForObject("SELECT coalesce(sum(amount),0) FROM refunds WHERE order_id=? AND state<>'failed'",BigDecimal.class,id).add(request.amount).compareTo((BigDecimal)o.get("total"))>0)throw bad("Exceeds remaining balance");
  db.update("INSERT INTO refunds(id,order_id,amount,state) VALUES(?,?,?,'pending')",key,id,request.amount);
  event(id,"REFUND_PENDING");
  if("DEMO".equals(o.get("mode_name")))finish(id,key,request.amount,"processed",null);
 }
 @PostMapping("/admin/orders/{id}/refunds/sync")
 void refunds(@PathVariable long id){
  var o=lock(id);
  for(var row:db.queryForList("SELECT * FROM refunds WHERE order_id=? AND state='pending'",id)){
   String key=(String)row.get("id");var amount=(BigDecimal)row.get("amount");
   var r=row.get("reference_id")==null?gateway.call("/payments/"+o.get("payment_ref")+"/refund",Map.of("amount",paise(amount),"receipt",key),key):gateway.call("/refunds/"+row.get("reference_id"),null,null);
   if(!Objects.equals(o.get("payment_ref"),r.path("payment_id").asText())||r.path("amount").asLong()!=paise(amount)||!"INR".equals(r.path("currency").asText()))throw bad("Refund mismatch");
   finish(id,key,amount,r.path("status").asText(),r.path("id").asText());
  }
 }
 void finish(long id,String key,BigDecimal amount,String state,String ref){
  if(!Set.of("processed","pending","failed").contains(state))throw bad("Unknown refund state");
  db.update("UPDATE refunds SET state=?,reference_id=? WHERE id=?",state,ref,key);
  if(state.equals("processed"))db.update("UPDATE shop_orders SET refunded=refunded+? WHERE id=?",amount,id);
  event(id,"REFUND_"+state);
 }
}
