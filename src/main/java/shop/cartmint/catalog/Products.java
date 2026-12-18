package shop.cartmint.catalog;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface Products extends JpaRepository<Product, Long>, JpaSpecificationExecutor<Product> {
  java.util.List<Product> findByParentIdOrderById(Long id);

  java.util.List<Product> findByParentIdIn(java.util.Collection<Long> ids);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select p from Product p where p.parentId=:id order by p.id")
  java.util.List<Product> lockChildren(@Param("id") long id);

  java.util.List<Product> findByCategoryId(Long id);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select p from Product p where p.id=:id")
  Optional<Product> lock(@Param("id") long id);
}
