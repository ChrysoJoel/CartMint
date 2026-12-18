package shop.cartmint.catalog;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.util.*;
import javax.imageio.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

final class ImageOptimizer {
  private static final Map<String, String> TYPES =
      Map.of("jpeg", "image/jpeg", "png", "image/png", "webp", "image/webp");

  static byte[] encode(MultipartFile file) {
    if (file.isEmpty() || file.getSize() > 8 * 1024 * 1024) throw invalid();
    try (var input = file.getInputStream();
        var stream = ImageIO.createImageInputStream(input)) {
      var readers = ImageIO.getImageReaders(stream);
      if (!readers.hasNext()) throw invalid();
      var reader = readers.next();
      try {
        String type = TYPES.get(reader.getFormatName().toLowerCase(Locale.ROOT));
        if (type == null || !type.equals(file.getContentType())) throw invalid();
        reader.setInput(stream, true, true);
        int w = reader.getWidth(0), h = reader.getHeight(0);
        if (w < 1 || h < 1 || w > 10000 || h > 10000 || (long) w * h > 16000000) throw invalid();
        reader.addIIOReadWarningListener(
            (source, warning) -> {
              throw invalid();
            });
        var original = reader.read(0);
        double scale = Math.min(1, 1800.0 / Math.max(w, h));
        var result =
            new BufferedImage(
                Math.max(1, (int) (w * scale)),
                Math.max(1, (int) (h * scale)),
                BufferedImage.TYPE_INT_RGB);
        var g = result.createGraphics();
        try {
          g.setRenderingHint(
              RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
          g.drawImage(original, 0, 0, result.getWidth(), result.getHeight(), Color.WHITE, null);
        } finally {
          g.dispose();
        }
        var output = new ByteArrayOutputStream();
        ImageIO.write(result, "jpeg", output);
        return output.toByteArray();
      } finally {
        reader.dispose();
      }
    } catch (IOException | RuntimeException ex) {
      throw invalid();
    }
  }

  private static ResponseStatusException invalid() {
    return new ResponseStatusException(
        HttpStatus.BAD_REQUEST, "Choose a valid JPG, PNG or WebP up to 8 MiB and 16 megapixels.");
  }
}
