package shop.cartmint.orders;
import java.security.Principal;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api")
@Transactional
class CustomerTools {
 final JdbcTemplate db;
 CustomerTools(JdbcTemplate db){this.db=db;}
 long owner(Principal p){return db.queryForObject("SELECT id FROM accounts WHERE email=? FOR UPDATE",Long.class,p.getName());}
 static ResponseStatusException bad(String msg){return new ResponseStatusException(HttpStatus.BAD_REQUEST,msg);}
 @GetMapping("/wishlist") List<Long> wishes(Principal p){return db.queryForList("SELECT product_id FROM wishes WHERE owner_id=?",Long.class,owner(p));}
 @PutMapping("/wishlist") List<Long> merge(Principal p,@RequestBody Set<Long> ids){
  long user=owner(p);
  if(ids.size()>500)throw bad("Too many saved products");
  for(Long id:ids)db.update("INSERT INTO wishes SELECT ?,id FROM products WHERE id=? AND parent_id IS NULL AND NOT EXISTS(SELECT 1 FROM wishes WHERE owner_id=? AND product_id=?)",user,id,user,id);
  return wishes(p);
 }
 @DeleteMapping("/wishlist/{id}") void unsave(Principal p,@PathVariable long id){db.update("DELETE FROM wishes WHERE owner_id=? AND product_id=?",owner(p),id);}
 record Address(UUID id,@NotBlank @Size(max=80) String recipient,@NotNull @Pattern(regexp="[6-9][0-9]{9}") String phone,
 @NotBlank @Size(max=180) String line1,@Size(max=180) String line2,@NotBlank @Size(max=80) String city,@NotBlank @Size(max=80) String state,
 @NotNull @Pattern(regexp="[1-9][0-9]{5}") String pin,boolean preferred){}
 @GetMapping("/addresses") List<Map<String,Object>> addresses(Principal p){return db.queryForList("SELECT id,details,preferred FROM addresses WHERE owner_id=? ORDER BY preferred DESC",owner(p));}
 @PostMapping("/addresses") void address(Principal p,@Valid @RequestBody Address a)throws Exception{
  long u=owner(p);
  String data=new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(a);
  if(data.length()>1100)throw bad("Address too long");
  boolean first=addresses(p).isEmpty()||a.preferred;
  if(first)db.update("UPDATE addresses SET preferred=false WHERE owner_id=?",u);
  if(a.id==null)db.update("INSERT INTO addresses VALUES(?,?,?,?)",UUID.randomUUID().toString(),u,data,first);
  else if(db.update("UPDATE addresses SET details=?,preferred=? WHERE owner_id=? AND id=?",data,first,u,a.id.toString())!=1)throw bad("Unknown address");
 }
 @DeleteMapping("/addresses/{id}") void remove(Principal p,@PathVariable String id){db.update("DELETE FROM addresses WHERE owner_id=? AND id=?",owner(p),id);}
 record Review(@Min(1) @Max(5) int stars,@NotBlank @Size(max=1000) String body){}
 @GetMapping("/ratings/{id}") Map<String,Object> ratings(@PathVariable long id,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="recent") String sort){
 var m=db.queryForMap("SELECT count(*) AS quantity,avg(stars) AS rating FROM reviews WHERE product_id=? AND approved=true",id);
 m.put("reviews",db.queryForList("SELECT stars,body,posted FROM reviews WHERE product_id=? AND approved=true ORDER BY "+(sort.equals("top")?"stars DESC,":"")+"posted DESC LIMIT 10 OFFSET ?",id,Math.max(0,page)*10L));return m;
 }
 @PutMapping("/reviews/{id}") void write(Principal p,@PathVariable long id,@Valid @RequestBody Review r){
 long u=owner(p);
 if(db.queryForList("SELECT 1 FROM shop_orders o JOIN order_items i ON i.order_id=o.id JOIN products p ON p.id=i.product_id WHERE o.account_id=? AND o.status='PAID' AND o.fulfillment NOT IN ('CANCELLED','RETURNED') AND coalesce(p.parent_id,p.id)=?",u,id).isEmpty())throw bad("A paid purchase is required.");
 erase(p,id);db.update("INSERT INTO reviews VALUES(?,?,?,?,false,CURRENT_TIMESTAMP)",u,id,r.stars,r.body);
 }
 @DeleteMapping("/reviews/{id}") void erase(Principal p,@PathVariable long id){db.update("DELETE FROM reviews WHERE owner_id=? AND product_id=?",owner(p),id);}
 @GetMapping("/admin/reviews") List<Map<String,Object>> queue(){return db.queryForList("SELECT * FROM reviews ORDER BY posted DESC");}
 @PutMapping("/admin/reviews/{product}/{user}") void approve(@PathVariable long product,@PathVariable long user,@RequestParam boolean approved){db.update("UPDATE reviews SET approved=? WHERE product_id=? AND owner_id=?",approved,product,user);}
}
