package shop.cartmint.catalog;

import static java.nio.charset.StandardCharsets.UTF_8;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.security.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class MediaStorage {
  final Path root;
  final String provider;
  private final String key, secret;
  private final HttpClient client =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  MediaStorage(
      @Value("${MEDIA_DIR:media}") String dir,
      @Value("${CLOUDINARY_CLOUD_NAME:}") String cloud,
      @Value("${CLOUDINARY_API_KEY:}") String key,
      @Value("${CLOUDINARY_API_SECRET:}") String secret) {
    root = Path.of(dir);
    this.key = key;
    this.secret = secret;
    provider = cloud.isBlank() ? "local" : cloud;
    if (!(cloud.isBlank() && key.isBlank() && secret.isBlank())
        && (!cloud.matches("[a-zA-Z0-9_-]{1,64}")
            || cloud.equals("local")
            || key.isBlank()
            || secret.isBlank()))
      throw new IllegalArgumentException("Configure all Cloudinary settings together");
  }

  void store(String id, byte[] bytes) throws Exception {
    if (provider.equals("local")) {
      Files.createDirectories(root);
      Files.write(root.resolve(id), bytes, StandardOpenOption.CREATE_NEW);
    } else request(id, bytes);
  }

  void delete(String id, String source) throws Exception {
    if (source.equals("local")) Files.deleteIfExists(root.resolve(id));
    else if (source.equals(provider)) request(id, null);
    else throw new IOException("Original Cloudinary account required");
  }

  private void request(String id, byte[] bytes) throws Exception {
    boolean upload = bytes != null;
    String params = "public_id=cartmint/" + id + "&timestamp=" + Instant.now().getEpochSecond();
    String signature =
        HexFormat.of()
            .formatHex(
                MessageDigest.getInstance("SHA-256").digest((params + secret).getBytes(UTF_8)));
    String body = params + "&api_key=" + URLEncoder.encode(key, UTF_8) + "&signature=" + signature;
    if (upload)
      body +=
          "&file="
              + URLEncoder.encode(
                  "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(bytes), UTF_8);
    var uri =
        URI.create(
            "https://api.cloudinary.com/v1_1/"
                + provider
                + "/image/"
                + (upload ? "upload" : "destroy"));
    var response =
        client.send(
            HttpRequest.newBuilder(uri)
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString());
    if (response.statusCode() != 200) throw new IOException("Cloud storage unavailable");
    var json = new ObjectMapper().readTree(response.body());
    if (upload
        ? !("cartmint/" + id).equals(json.path("public_id").asText())
        : !Set.of("ok", "not found").contains(json.path("result").asText()))
      throw new IOException("Unexpected media response");
  }
}
