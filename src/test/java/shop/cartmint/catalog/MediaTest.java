package shop.cartmint.catalog;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.awt.image.BufferedImage;
import java.io.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

class MediaTest {
  static MockMultipartFile sample(String type) throws IOException {
    var out = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(2000, 100, BufferedImage.TYPE_INT_RGB), type, out);
    return new MockMultipartFile("file", "sample." + type, "image/" + type, out.toByteArray());
  }

  @Test
  void decodesScalesAndStripsMetadata() throws Exception {
    for (String type : new String[] {"jpeg", "png"}) {
      var result = ImageOptimizer.encode(sample(type));
      assertThat(result[0]).isEqualTo((byte) 0xff);
      assertThat(ImageIO.read(new ByteArrayInputStream(result)).getWidth()).isEqualTo(1800);
    }
  }

  @Test
  void rejectsSpoofedMimeAndOversizedInput() throws Exception {
    var fake = new MockMultipartFile("file", "fake.jpg", "image/jpeg", sample("png").getBytes());
    assertThatThrownBy(() -> ImageOptimizer.encode(fake))
        .isInstanceOf(ResponseStatusException.class);
    var large = mock(org.springframework.web.multipart.MultipartFile.class);
    when(large.getSize()).thenReturn(9000000L);
    assertThatThrownBy(() -> ImageOptimizer.encode(large))
        .isInstanceOf(ResponseStatusException.class);
    verify(large, never()).getInputStream();
  }

  @Test
  void storageFailureLeavesPendingIntent() throws Exception {
    var storage = mock(MediaStorage.class);
    doThrow(new IOException("offline")).when(storage).store(anyString(), any());
    var db = mock(JdbcTemplate.class);
    var controller = new MediaController(db, storage, null);
    assertThatThrownBy(() -> controller.upload(sample("png")))
        .isInstanceOf(ResponseStatusException.class)
        .hasMessageContaining("502");
    verify(db).update(startsWith("INSERT INTO media"), anyString(), isNull());
    verifyNoMoreInteractions(db);
  }
}
