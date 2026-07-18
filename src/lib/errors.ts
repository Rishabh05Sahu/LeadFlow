/**
 * Application error taxonomy.
 *
 * Services throw these instead of raw `Error`s so that transport layers
 * (server actions, route handlers) can map a failure to the right status code
 * and a safe, user-facing message without inspecting error strings.
 */

export type AppErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

/** Field-keyed validation messages, matching Zod's flattened shape. */
export type FieldErrors = Record<string, string[]>;

export abstract class AppError extends Error {
  abstract readonly code: AppErrorCode;
  abstract readonly status: number;

  /**
   * Whether {@link message} is safe to show to an end user. Errors that may
   * embed internal detail set this to false and are replaced with a generic
   * message at the boundary.
   */
  readonly isPublic: boolean = true;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ValidationError extends AppError {
  readonly code = "VALIDATION" as const;
  readonly status = 400;

  constructor(
    message = "The submitted data is invalid.",
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

export class UnauthorizedError extends AppError {
  readonly code = "UNAUTHORIZED" as const;
  readonly status = 401;

  constructor(message = "You must be signed in to do that.") {
    super(message);
  }
}

export class ForbiddenError extends AppError {
  readonly code = "FORBIDDEN" as const;
  readonly status = 403;

  constructor(message = "You do not have permission to do that.") {
    super(message);
  }
}

export class NotFoundError extends AppError {
  readonly code = "NOT_FOUND" as const;
  readonly status = 404;

  constructor(resource = "Resource") {
    super(`${resource} was not found.`);
  }
}

export class ConflictError extends AppError {
  readonly code = "CONFLICT" as const;
  readonly status = 409;
}

export class RateLimitedError extends AppError {
  readonly code = "RATE_LIMITED" as const;
  readonly status = 429;

  constructor(
    message = "Too many requests. Please try again shortly.",
    readonly retryAfterSeconds = 60,
  ) {
    super(message);
  }
}

export class InternalServerError extends AppError {
  readonly code = "INTERNAL" as const;
  readonly status = 500;
  override readonly isPublic = false;

  constructor(message = "Something went wrong on our end.") {
    super(message);
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Message shown when an error is not safe to surface verbatim. */
export const GENERIC_ERROR_MESSAGE =
  "Something went wrong. Please try again, or contact support if it keeps happening.";
