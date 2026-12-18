package shop.cartmint.auth;

import jakarta.persistence.*;

@Entity
@Table(name = "accounts")
public class Account {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  private java.time.Instant registeredAt;

  @PrePersist
  void stamp() {
    registeredAt = java.time.Instant.now();
  }

  private String email;

  @Column(name = "password_hash")
  private String passwordHash;

  private String role;

  protected Account() {}

  public Account(String email, String passwordHash, String role) {
    this.email = email;
    this.passwordHash = passwordHash;
    this.role = role;
  }

  public Long getId() {
    return id;
  }

  public String getEmail() {
    return email;
  }

  public String getPasswordHash() {
    return passwordHash;
  }

  public String getRole() {
    return role;
  }
}
