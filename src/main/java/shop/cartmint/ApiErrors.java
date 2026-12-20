package shop.cartmint;

import org.springframework.http.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiErrors {
  @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
  ProblemDetail duplicate() {
    return ProblemDetail.forStatusAndDetail(
        HttpStatus.CONFLICT, "Check unique SKUs, names and related records.");
  }

  @ExceptionHandler(ResponseStatusException.class)
  ProblemDetail business(ResponseStatusException e) {
    return ProblemDetail.forStatusAndDetail(
        e.getStatusCode(), e.getReason() == null ? "Request failed" : e.getReason());
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ProblemDetail invalid(MethodArgumentNotValidException e) {
    var error = e.getBindingResult().getFieldErrors().getFirst();
    return ProblemDetail.forStatusAndDetail(
        HttpStatus.BAD_REQUEST, error.getField() + " " + error.getDefaultMessage());
  }
}
