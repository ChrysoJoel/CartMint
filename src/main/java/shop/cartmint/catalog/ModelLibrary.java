package shop.cartmint.catalog;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.http.ResponseEntity;

@RestController
@RequestMapping("/api")
class ModelLibrary {
  private final JdbcTemplate db;
  private final CatalogTree tree;
  ModelLibrary(JdbcTemplate db,CatalogTree tree){this.db=db;this.tree=tree;}

  void assign(Product p,String id,Studio studio,List<String> gallery){
    if(id!=null && db.queryForList("SELECT id FROM studio_models WHERE id=?",id).isEmpty())
      throw Category.invalid("Unknown model.");
    if(studio!=null && studio.poster()!=null && !gallery.contains(studio.poster()))
      throw Category.invalid("Choose a poster from this gallery.");
    p.modelId=id;
    p.studio=studio;
  }

  @GetMapping("/admin/models")
  List<Map<String,Object>> list(){
    return db.queryForList("SELECT m.*, (SELECT count(*) FROM products p WHERE p.model_id=m.id) AS uses_count FROM studio_models m ORDER BY filename");
  }

  @PostMapping("/admin/models")
  @Transactional
  Map<String,String> upload(@RequestParam MultipartFile file) throws java.io.IOException {
    String name=Objects.toString(file.getOriginalFilename(),"");
    if(!name.matches("(?i)[^/\\\\\\p{Cntrl}]{1,150}\\.(glb|gltf)") || file.getSize()>8388608)
      throw Category.invalid("Choose a GLB or embedded glTF up to 8 MiB.");
    byte[] raw=file.getBytes();
    ModelCheck.verify(raw,name.toLowerCase(Locale.ROOT).endsWith(".glb"));
    String data=Base64.getEncoder().encodeToString(raw);
    String id=UUID.randomUUID().toString();
    db.update("INSERT INTO studio_models VALUES(?,?,?)",id,name,raw.length);
    for(int i=0;i<data.length();i+=60000)
      db.update("INSERT INTO model_parts VALUES(?,?,?)",id,i,data.substring(i,Math.min(data.length(),i+60000)));
    return Map.of("id",id);
  }

  @DeleteMapping("/admin/models/{id}")
  @Transactional
  void remove(@PathVariable String id){
    tree.lock();
    if(db.update("DELETE FROM studio_models WHERE id=? AND NOT EXISTS (SELECT 1 FROM products WHERE model_id=?)",id,id)!=1)
      throw Category.invalid("Remove product references first.");
  }

  @GetMapping("/media/models/{id}")
  @Transactional(readOnly=true)
  ResponseEntity<byte[]> get(@PathVariable String id){
    var parts=db.queryForList("SELECT payload FROM model_parts WHERE model_id=? ORDER BY seq",String.class,id);
    if(parts.isEmpty()) return ResponseEntity.notFound().build();
    return ResponseEntity.ok().header("Content-Type","application/octet-stream")
        .header("Cache-Control","public,max-age=86400")
        .body(Base64.getDecoder().decode(String.join("",parts)));
  }
}
