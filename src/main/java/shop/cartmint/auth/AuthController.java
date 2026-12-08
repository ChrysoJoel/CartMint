package shop.cartmint.auth;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
public class AuthController {
  private final Accounts accounts;
  private final BCryptPasswordEncoder encoder;
  private final HttpSessionSecurityContextRepository contexts;

  public AuthController(
      Accounts accounts,
      BCryptPasswordEncoder encoder,
      HttpSessionSecurityContextRepository contexts) {
    this.accounts = accounts;
    this.encoder = encoder;
    this.contexts = contexts;
  }

  public record Signup(
      @NotBlank @Email @Size(max = 190) String email,
      @NotNull @Size(min = 10, max = 72) String password) {}

  public record Session(String email, String role, String csrf) {}

  @GetMapping("/health")
  public Map<String, String> health() {
    return Map.of("status", "UP");
  }

  @GetMapping("/session")
  public Session session(Authentication a, CsrfToken csrf) {
    return new Session(
        a == null ? null : a.getName(),
        a == null ? null : a.getAuthorities().iterator().next().getAuthority().substring(5),
        csrf.getToken());
  }

  @PostMapping("/register")
  @ResponseStatus(HttpStatus.CREATED)
  public void register(
      @Valid @RequestBody Signup signup, HttpServletRequest req, HttpServletResponse res) {
    if (signup.password().getBytes(StandardCharsets.UTF_8).length > 72)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password exceeds 72 UTF-8 bytes");
    create(signup.email().strip().toLowerCase(Locale.ROOT), signup.password(), req, res);
  }

  @PostMapping("/demo")
  @ResponseStatus(HttpStatus.CREATED)
  public void demo(HttpServletRequest req, HttpServletResponse res) {
    create("guest-" + UUID.randomUUID() + "@demo.invalid", UUID.randomUUID().toString(), req, res);
  }

  private void create(
      String email, String password, HttpServletRequest req, HttpServletResponse res) {
    try {
      accounts.saveAndFlush(new Account(email, encoder.encode(password), "CUSTOMER"));
    } catch (DataIntegrityViolationException ex) {
      throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered");
    }
    var old = req.getSession(false);
    if (old != null) old.invalidate();
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(
            email, null, List.of(new SimpleGrantedAuthority("ROLE_CUSTOMER"))));
    SecurityContextHolder.setContext(context);
    contexts.saveContext(context, req, res);
  }
}
