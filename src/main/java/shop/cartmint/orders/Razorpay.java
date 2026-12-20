package shop.cartmint.orders;
import java.math.BigDecimal;
import java.util.*;
import java.security.MessageDigest;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import static java.nio.charset.StandardCharsets.UTF_8;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import static shop.cartmint.orders.CustomerTools.bad;

@Component
class Razorpay {
 final String key, secret, webhook,mode;
 final RestClient api;
 Razorpay(@Value("${RAZORPAY_KEY_ID:}")String key,@Value("${RAZORPAY_KEY_SECRET:}")String secret,
  @Value("${RAZORPAY_WEBHOOK_SECRET:}")String webhook,@Value("${PAYMENT_MODE:DEMO}")String mode){
  if(!Set.of("DEMO","RAZORPAY_TEST").contains(mode)||(!key.isEmpty()&&!key.matches("rzp_test_[A-Za-z0-9]+"))||
    (!mode.equals("DEMO")&&(key.isBlank()||secret.isBlank()||webhook.isBlank())))throw new IllegalStateException("Only configured Razorpay test mode or DEMO allowed");
  this.key=key;this.secret=secret;this.webhook=webhook;this.mode=mode;
  var factory=new SimpleClientHttpRequestFactory();factory.setConnectTimeout(3000);factory.setReadTimeout(6000);
  api=RestClient.builder().requestFactory(factory).baseUrl("https://api.razorpay.com/v1").defaultHeaders(h->h.setBasicAuth(key,secret)).build();
 }
 static long paise(BigDecimal amount){return amount.movePointRight(2).longValueExact();}
 static void verify(String secret,byte[] data,String signature){
  try{
   if(secret.isBlank())throw bad("Disabled");
   Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(secret.getBytes(UTF_8),"HmacSHA256"));
   if(MessageDigest.isEqual(mac.doFinal(data),HexFormat.of().parseHex(signature)))return;
  }catch(Exception ignored){}
  throw bad("Invalid signature");
 }
 JsonNode call(String path,Object body,String token){
  if(!mode.equals("RAZORPAY_TEST"))throw bad("Test provider disabled");
  try{
   if(body==null)return api.get().uri(path).retrieve().body(JsonNode.class);
   var req=api.post().uri(path);
   if(token!=null)req.header("X-Refund-Idempotency",token);
   return req.body(body).retrieve().body(JsonNode.class);
  }catch(Exception e){throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_GATEWAY,"Test provider unavailable. Reconcile before retry.");}
 }
}
