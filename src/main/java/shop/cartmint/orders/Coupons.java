package shop.cartmint.orders;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.*;
import java.time.*;
import java.util.*;
import java.security.Principal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import static shop.cartmint.orders.CustomerTools.bad;

@RestController
@RequestMapping("/api")
@Transactional
class Coupons {
 final JdbcTemplate db;
 Coupons(JdbcTemplate db){this.db=db;}
 record Coupon(@NotNull @Pattern(regexp="[A-Z0-9_-]{1,32}") String code,boolean percent,
 @NotNull @Positive @Digits(integer=12,fraction=2) BigDecimal amount,@NotNull @PositiveOrZero BigDecimal minimum,@NotNull @PositiveOrZero BigDecimal cap,
 @NotNull LocalDate starts,@NotNull LocalDate ends,@Positive int quota,@Positive int perUser,Long product,Long category,boolean active){}
 @GetMapping("/admin/coupons") List<Map<String,Object>> list(){return db.queryForList("SELECT * FROM coupons ORDER BY code");}
 @PostMapping("/admin/coupons") void save(@Valid @RequestBody Coupon c){
 if(c.starts.isAfter(c.ends)||c.percent&&c.amount.compareTo(BigDecimal.valueOf(100))>0)throw bad("Check dates and percentage");
 db.update("DELETE FROM coupons WHERE code=?",c.code);
 db.update("INSERT INTO coupons VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",c.code,c.percent,c.amount,c.minimum,c.cap,c.starts,c.ends,c.quota,c.perUser,c.product,c.category,c.active);
 }
 @PostMapping("/quote") Map<String,BigDecimal> quote(Principal p,@RequestBody @Valid OrderService.Checkout cart){
 long user=db.queryForObject("SELECT id FROM accounts WHERE email=?",Long.class,p.getName());
 return calculate(user,cart);
 }
 Map<String,BigDecimal> calculate(long owner,OrderService.Checkout cart){
 String code=cart.coupon();
 Map<String,Object> c=null;
 if(code!=null&&!code.isBlank()){
 var rows=db.queryForList("SELECT * FROM coupons WHERE code=? AND active=true AND CURRENT_DATE BETWEEN starts AND ends FOR UPDATE",code);
 if(rows.isEmpty())throw bad("Invalid or expired coupon");
 c=rows.getFirst();check(owner,code,c);
 }
 BigDecimal total=BigDecimal.ZERO,eligible=total,discount=total;
 var ids=new HashMap<Long,Integer>();
 for(var i:cart.items())if(ids.put(i.productId(),i.quantity())!=null)throw bad("Repeated item");
 var rows=db.queryForList("SELECT id,price,category_id,parent_id FROM products WHERE id IN ("+String.join(",",Collections.nCopies(ids.size(),"?"))+")",ids.keySet().toArray());
 if(rows.size()!=ids.size())throw bad("Product unavailable");
 for(var item:rows){
 var value=((BigDecimal)item.get("price")).multiply(BigDecimal.valueOf(ids.get(item.get("id"))));total=total.add(value);
 if(c!=null&&(c.get("product_id")==null||c.get("product_id").equals(item.get("id"))||c.get("product_id").equals(item.get("parent_id")))&&(c.get("category_id")==null||c.get("category_id").equals(item.get("category_id"))))eligible=eligible.add(value);
 }
 if(c!=null){
 if(eligible.signum()==0||total.compareTo((BigDecimal)c.get("minimum"))<0)throw bad("Minimum or eligibility not met");
 var a=(BigDecimal)c.get("amount");var cap=(BigDecimal)c.get("cap");
 discount=(Boolean)c.get("percent_off")?eligible.multiply(a).movePointLeft(2):a;
 if(cap.signum()>0)discount=discount.min(cap);
 discount=discount.min(eligible).setScale(2,RoundingMode.HALF_UP);
 }
 return Map.of("discount",discount,"total",total.subtract(discount));
 }
 void check(long user,String code,Map<String,Object> c){
 var used=db.queryForList("SELECT account_id FROM shop_orders WHERE coupon=? AND (status='PAID' OR held_until IS NOT NULL) FOR UPDATE",code);
 if(used.size()>=(int)c.get("quota")||used.stream().filter(x->x.get("account_id").equals(user)).count()>=(int)c.get("per_user"))throw bad("Coupon usage limit reached");
 }
 void redeem(long id){
 var o=db.queryForMap("SELECT account_id,coupon FROM shop_orders WHERE id=?",id);
 if(o.get("coupon")==null)return;
 String code=(String)o.get("coupon");
 var rows=db.queryForList("SELECT * FROM coupons WHERE code=? AND active=true AND CURRENT_DATE BETWEEN starts AND ends FOR UPDATE",code);
 if(rows.isEmpty())throw bad("Coupon expired");check((long)o.get("account_id"),code,rows.getFirst());
 }
}
