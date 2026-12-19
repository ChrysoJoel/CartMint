package shop.cartmint.catalog;
import java.util.*;
import java.math.BigDecimal;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.config.annotation.*;

@RestController
class Discovery implements WebMvcConfigurer {
 private final Products products;
 private final Categories categories;
 Discovery(Products p,Categories c){products=p;categories=c;}
 public void addResourceHandlers(ResourceHandlerRegistry r){
  r.addResourceHandler("/assets/**").addResourceLocations("classpath:/static/assets/")
    .setCacheControl(org.springframework.http.CacheControl.maxAge(java.time.Duration.ofDays(365)).cachePublic().immutable());
 }
 @GetMapping("/api/discover")
 Map<String,Object> discover(@RequestParam Map<String,String> params,
   @RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size,
   @RequestParam(required=false) BigDecimal min,@RequestParam(required=false) BigDecimal max){
  var visible=new HashSet<Long>();
  var nodes=categories.findAll();
  boolean added=true;
  while(added){added=false;for(var c:nodes)if(c.enabled&&!c.archived&&(c.parentId==null||visible.contains(c.parentId)))added|=visible.add(c.id);}
  var ids=new HashSet<Long>();
  String q=params.getOrDefault("q","").strip().toLowerCase(Locale.ROOT);
  for(var c:nodes)if(!q.isEmpty()&&c.name.toLowerCase(Locale.ROOT).contains(q))ids.add(c.id);
  var scope=new HashSet<Long>();
  for(var c:nodes)if(c.id.toString().equals(params.get("category")))scope.add(c.id);
  for(var set:List.of(scope,ids)){
   boolean changed=true;
   while(changed){changed=false;for(var c:nodes)if(set.contains(c.parentId))changed|=set.add(c.id);}
  }
  var result=products.findAll((p,query,b)->{
   var f=new ArrayList<Predicate>();
   f.add(b.isNull(p.get("parentId"))); f.add(b.isTrue(p.get("visible")));f.add(b.isTrue(p.get("enabled")));
   f.add(b.equal(p.get("publication"),"PUBLISHED"));
   f.add(b.or(b.isNull(p.get("categoryId")),p.get("categoryId").in(visible)));
   if(params.containsKey("category"))f.add(p.get("categoryId").in(scope));
   if(!q.isEmpty())f.add(b.or(b.like(b.lower(p.get("name")),"%"+q+"%"),p.get("categoryId").in(ids)));
   if(params.containsKey("brand"))f.add(b.equal(p.get("brandId"),params.get("brand")));
   if(params.containsKey("stock"))f.add(b.gt(p.get("availableUnits"),0));
   if(min!=null)f.add(b.ge(p.get("displayPrice"),min));
   if(max!=null)f.add(b.le(p.get("displayPrice"),max));
   params.forEach((key,value)->{
    if(key.startsWith("attr.")){
     try{
      String json=new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(Map.of(key.substring(5),value));
      f.add(b.gt(b.locate(p.get("rawSpecs"),json.substring(1,json.length()-1)),0));
     }catch(Exception e){throw Category.invalid("Invalid filter");}
    }
   });
   return b.and(f.toArray(Predicate[]::new));
  },PageRequest.of(Math.max(page,0),Math.clamp(size,1,100),(switch(params.getOrDefault("sort","")){
    case "low"->Sort.by("displayPrice");case "high"->Sort.by("displayPrice").descending();
    case "new"->Sort.by("id").descending();case "name"->Sort.by("name");default->Sort.by("featured").descending();
  }).and(Sort.by("id"))));
  return Map.of("ids",result.map(x->x.id).getContent(),"total",result.getTotalElements());
 }
}
