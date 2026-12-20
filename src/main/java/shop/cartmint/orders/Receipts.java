package shop.cartmint.orders;
import java.security.Principal;
import java.util.*;
import java.time.LocalDate;
import java.math.BigDecimal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.ResponseEntity;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import static shop.cartmint.orders.CustomerTools.bad;

@RestController
@RequestMapping("/api")
class Receipts {
 final JdbcTemplate db;
 final ObjectMapper json;
 Receipts(JdbcTemplate db,ObjectMapper json){this.db=db;this.json=json;}
 record Shipping(@NotBlank @Size(max=80) String courier,@NotBlank @Size(max=80) String number,
 @Size(max=450) @Pattern(regexp="https://[a-zA-Z0-9.-]+(/[^ ]*)?|") String url,LocalDate eta){}
 @PutMapping("/admin/orders/{id}/shipping")
 void ship(@PathVariable long id,@RequestBody @Valid Shipping s)throws Exception{
 if(db.update("UPDATE shop_orders SET shipment=? WHERE id=? AND status='PAID' AND fulfillment IN ('CONFIRMED','PROCESSING','SHIPPED')",json.writeValueAsString(s),id)!=1)throw bad("Not ready to ship");
 }
 @GetMapping("/orders/{id}/business")
 Map<String,Object> detail(@PathVariable long id,Principal p,HttpServletRequest req){
 var rows=db.queryForList("SELECT o.id,o.total,o.discount,o.refunded,o.status,o.mode_name,o.delivery,o.coupon,o.fulfillment,o.shipment,o.created_at,o.paid_at FROM shop_orders o JOIN accounts a ON a.id=o.account_id WHERE o.id=? AND (a.email=? OR ?=1)",id,p.getName(),req.isUserInRole("ADMIN")?1:0);
 if(rows.isEmpty())throw bad("Order unavailable");
 var o=rows.getFirst();
 o.put("refunds",db.queryForList("SELECT amount,state,created FROM refunds WHERE order_id=?",id));
 o.put("events",db.queryForList("SELECT kind,logged FROM payment_events WHERE order_id=? ORDER BY logged",id));return o;
 }
 @GetMapping("/orders/{id}/invoice")
 @Transactional(readOnly=true)
 ResponseEntity<byte[]> invoice(@PathVariable long id,Principal p,HttpServletRequest req)throws Exception{
 var o=detail(id,p,req);
 if(!"PAID".equals(o.get("status")))throw bad("Payment required");
 var text=new ArrayList<String>();
 text.add("CartMint | "+o.get("mode_name")+" invoice CM-"+id);
 text.add("Order #"+id+"   PAID   "+Objects.requireNonNullElse(o.get("paid_at"),o.get("created_at")));
 text.add("Customer account "+db.queryForObject("SELECT account_id FROM shop_orders WHERE id=?",Long.class,id));
 if(o.get("delivery")!=null){
 var a=json.readTree((String)o.get("delivery"));
 for(String k:List.of("recipient","phone","line1","line2","city","state","pin"))text.add(a.path(k).asText(""));
 text.add("India");
 }
 for(var l:db.queryForList("SELECT name,choice,price,quantity FROM order_items WHERE order_id=? ORDER BY id",id)){
 text.add(l.get("name")+" "+Objects.toString(l.get("choice"),""));
 text.add(l.get("quantity")+" x INR "+l.get("price")+" = INR "+((BigDecimal)l.get("price")).multiply(new BigDecimal(l.get("quantity").toString())));
 }
 text.add("Discount INR "+o.get("discount")+"   Shipping INR 0.00");
 text.add("Paid INR "+o.get("total")+" | No real funds transferred");
 try(var pdf=new PDDocument();var out=new java.io.ByteArrayOutputStream()){
 var font=new PDType1Font(Standard14Fonts.FontName.HELVETICA);
 var lines=new ArrayList<String>();
 for(String raw:text){String line=raw.replaceAll("[^ -~]","?");for(int i=0;i<line.length();i+=72)lines.add(line.substring(i,Math.min(i+72,line.length())));}
 for(int i=0;i<lines.size();i+=42){
 var page=new PDPage();pdf.addPage(page);
 try(var stream=new PDPageContentStream(pdf,page)){
 stream.beginText();stream.setFont(font,11);stream.newLineAtOffset(45,740);
 for(String line:lines.subList(i,Math.min(i+42,lines.size()))){stream.showText(line);stream.newLineAtOffset(0,-16);}
 stream.endText();}
 }
 pdf.save(out);return ResponseEntity.ok().header("Content-Disposition","attachment; filename=CM-"+id+".pdf").header("Content-Type","application/pdf").body(out.toByteArray());
 }
 }
}
