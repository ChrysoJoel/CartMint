package shop.cartmint.catalog;

import com.fasterxml.jackson.databind.*;
import java.nio.*;
import java.util.*;

final class ModelCheck {
  private static final ObjectMapper JSON = new ObjectMapper()
      .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
      .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

  static void verify(byte[] bytes,boolean glb){
    try {
      byte[] json=bytes;
      int length=0;
      if(glb){
        var b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        require(b.getInt()==0x46546c67 && b.getInt()==2 && b.getInt()==bytes.length);
        int n=b.getInt();
        require(n>0 && n<=b.remaining()-12 && n%4==0 && b.getInt()==0x4e4f534a);
        json=new byte[n]; b.get(json);
        length=b.getInt();
        require(b.getInt()==0x004e4942 && length==b.remaining());
      }
      JsonNode root=JSON.readTree(json);
      require("2.0".equals(root.at("/asset/version").asText()) && root.path("buffers").size()==1);
      checkTree(root,0);
      var buffer=root.at("/buffers/0");
      if(!glb){
        String uri=buffer.path("uri").asText();
        String prefix="data:application/octet-stream;base64,";
        require(uri.startsWith(prefix));
        length=Base64.getDecoder().decode(uri.substring(prefix.length())).length;
      }else require(!buffer.has("uri"));
      int size=buffer.required("byteLength").asInt(-1);
      require(size>0 && size<=length && length-size<4);
      var views=root.required("bufferViews");
      for(var v:views){
        long offset=v.path("byteOffset").asInt(), span=v.required("byteLength").asInt();
        require(v.required("buffer").asInt()==0 && offset>=0 && span>0 && offset+span<=size);
      }
      long total=0;
      var accessors=root.required("accessors");
      for(var a:accessors){
        int count=a.required("count").asInt();
        var view=views.required(a.required("bufferView").asInt());
        int width=switch(a.required("componentType").asInt()){
          case 5120,5121 -> 1; case 5122,5123 -> 2; case 5125,5126 -> 4; default -> 0;};
        width*=switch(a.required("type").asText()){
          case "SCALAR" -> 1; case "VEC2" -> 2; case "VEC3" -> 3; case "VEC4" -> 4; default -> 0;};
        long stride=view.path("byteStride").asInt(width),start=a.path("byteOffset").asInt();
        require(width>0 && stride>=width && stride<=252 && count>0 && start>=0 &&
            start+(count-1L)*stride+width<=view.get("byteLength").asInt() && (total+=count)<=3000000);
      }
      var nodes=root.required("nodes");
      require(nodes.isArray() && nodes.size()<=500);
      var seen=new HashSet<Integer>();
      for(var i:root.required("scenes").required(root.path("scene").asInt()).required("nodes"))
        visit(nodes,i.asInt(),seen,0);
      require(seen.size()==nodes.size() && root.required("meshes").size()>0);
      for(var mesh:root.get("meshes"))
        for(var p:mesh.required("primitives")){
          var pos=accessors.required(p.required("attributes").required("POSITION").asInt());
          require("VEC3".equals(pos.path("type").asText()) && pos.path("componentType").asInt()==5126);
        }
    }catch(Exception e){
      throw Category.invalid("Use a self-contained glTF 2 mesh with one buffer, standard materials and no textures or extensions.");
    }
  }
  private static void visit(JsonNode nodes,int i,Set<Integer> seen,int depth){
    require(depth<48 && seen.add(i));
    for(var child:nodes.required(i).path("children"))visit(nodes,child.asInt(),seen,depth+1);
  }
  private static void checkTree(JsonNode n,int depth){
    require(depth<48 && n.size()<4096);
    for(String key:List.of("images","textures","sparse","extensions","animations","skins","targets","__proto__","constructor","extras"))
      require(!n.has(key));
    for(var child:n)checkTree(child,depth+1);
  }
  private static void require(boolean ok){if(!ok)throw new IllegalArgumentException();}
}
