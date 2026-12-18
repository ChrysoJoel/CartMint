package shop.cartmint.catalog;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class ModelCheckTest {
  private final String mesh="""
      {"asset":{"version":"2.0"},"scenes":[{"nodes":[0]}],"nodes":[{"mesh":0}],
       "buffers":[{"uri":"data:application/octet-stream;base64,AAAAAAAAAAAAAAAA","byteLength":12}],
       "bufferViews":[{"buffer":0,"byteLength":12}],
       "accessors":[{"bufferView":0,"count":1,"type":"VEC3","componentType":5126}],
       "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}]}
      """;
  @Test void embedded(){ModelCheck.verify(mesh.getBytes(),false);}
  @Test void external(){assertThrows(RuntimeException.class,()->ModelCheck.verify(mesh.replace("data:","https:").getBytes(),false));}
  @Test void corrupt(){assertThrows(RuntimeException.class,()->ModelCheck.verify(mesh.getBytes(),true));}
  @Test void bounds(){assertThrows(RuntimeException.class,()->ModelCheck.verify(mesh.replace("12","99").getBytes(),false));}
}
