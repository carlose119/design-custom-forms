import { ErrorCode } from "@repo/types";

/**
 * AppError — typed application error.
 *
 * Services throw AppError; middleware/error.ts catches it and maps to the
 * standard error envelope { error: { code, message } }.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, status: number, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
  }

  // ── Factories ──────────────────────────────────────────────────────────────

  static unauthenticated(): AppError {
    return new AppError(ErrorCode.UNAUTHENTICATED, 401, "Authentication required");
  }

  static invalidCredentials(): AppError {
    return new AppError(ErrorCode.INVALID_CREDENTIALS, 401, "Invalid email or password");
  }

  static emailNotConfirmed(): AppError {
    return new AppError(
      ErrorCode.EMAIL_NOT_CONFIRMED,
      403,
      "Email address has not been confirmed. Check your inbox."
    );
  }

  static emailTaken(): AppError {
    return new AppError(ErrorCode.EMAIL_TAKEN, 409, "An account with this email already exists");
  }

  static invalidToken(): AppError {
    return new AppError(ErrorCode.INVALID_TOKEN, 400, "The provided token is invalid");
  }

  static tokenExpired(): AppError {
    return new AppError(ErrorCode.TOKEN_EXPIRED, 410, "The provided token has expired");
  }

  static rateLimited(): AppError {
    return new AppError(
      ErrorCode.RATE_LIMITED,
      429,
      "Too many requests. Please try again later."
    );
  }

  static notFound(): AppError {
    return new AppError(ErrorCode.NOT_FOUND, 404, "Resource not found");
  }

  static validation(message: string): AppError {
    return new AppError(ErrorCode.VALIDATION, 400, message);
  }

  /**
   * submissionValidation — field-level validation failure on public form submit.
   * Returns 422 (Unprocessable Entity) to distinguish from 400 (Bad Request).
   */
  static submissionValidation(message: string): AppError {
    return new AppError(ErrorCode.VALIDATION, 422, message);
  }

  static noFields(): AppError {
    return new AppError(
      ErrorCode.NO_FIELDS,
      422,
      "Cannot publish a form with no fields"
    );
  }

  static formClosed(): AppError {
    return new AppError(
      ErrorCode.FORM_CLOSED,
      409,
      "This form is no longer accepting responses"
    );
  }

  static internal(message = "An internal error occurred"): AppError {
    return new AppError(ErrorCode.INTERNAL, 500, message);
  }
}
