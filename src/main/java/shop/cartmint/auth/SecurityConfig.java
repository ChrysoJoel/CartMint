package shop.cartmint.auth;

import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.*;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;

@Configuration
public class SecurityConfig {
  @Bean
  BCryptPasswordEncoder encoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  HttpSessionSecurityContextRepository contexts() {
    return new HttpSessionSecurityContextRepository();
  }

  @Bean
  UserDetailsService users(Accounts accounts) {
    return email -> {
      Account a =
          accounts
              .findByEmail(email.strip().toLowerCase(Locale.ROOT))
              .orElseThrow(() -> new UsernameNotFoundException("Invalid credentials"));
      return User.withUsername(a.getEmail())
          .password(a.getPasswordHash())
          .roles(a.getRole())
          .build();
    };
  }

  @Bean
  SecurityFilterChain filter(HttpSecurity http, HttpSessionSecurityContextRepository contexts)
      throws Exception {
    http.csrf(c -> c.ignoringRequestMatchers(new org.springframework.security.web.util.matcher.AntPathRequestMatcher("/api/razorpay/webhook","POST")));
    http.securityContext(c -> c.securityContextRepository(contexts))
        .authorizeHttpRequests(
            a ->
                a.requestMatchers("/api/admin/**")
                    .hasRole("ADMIN")
                    .requestMatchers(HttpMethod.POST,"/api/razorpay/webhook").permitAll()
                    .requestMatchers(HttpMethod.GET,"/api/discover","/api/ratings/*").permitAll()
                    .requestMatchers(
                        HttpMethod.GET,
                        "/api/settings",
                        "/api/products",
                        "/api/categories",
                        "/api/media/**",
                        "/api/session",
                        "/api/health")
                    .permitAll()
                    .requestMatchers(HttpMethod.POST, "/api/login", "/api/register", "/api/demo")
                    .permitAll()
                    .requestMatchers("/api/**")
                    .authenticated()
                    .anyRequest()
                    .permitAll())
        .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> res.sendError(401)))
        .formLogin(
            f ->
                f.loginProcessingUrl("/api/login")
                    .successHandler((req, res, auth) -> res.setStatus(204))
                    .failureHandler((req, res, ex) -> res.sendError(401)))
        .logout(
            l ->
                l.logoutUrl("/api/logout")
                    .invalidateHttpSession(true)
                    .deleteCookies("JSESSIONID")
                    .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)));
    return http.build();
  }

  @Bean
  ApplicationRunner seedAdmin(
      Accounts accounts,
      BCryptPasswordEncoder encoder,
      @Value("${ADMIN_EMAIL:}") String email,
      @Value("${ADMIN_PASSWORD:}") String password) {
    return args -> {
      if (email.isBlank() && password.isBlank()) return;
      if (email.isBlank()
          || password.length() < 12
          || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
        throw new IllegalArgumentException(
            "Configure ADMIN_EMAIL and a 12+ character ADMIN_PASSWORD (max 72 bytes)");
      String normalized = email.strip().toLowerCase(Locale.ROOT);
      if (accounts.findByEmail(normalized).isEmpty())
        accounts.save(new Account(normalized, encoder.encode(password), "ADMIN"));
    };
  }
}
