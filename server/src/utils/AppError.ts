/** An error that is safe to show to the client, with an HTTP status. */
export class AppError extends Error {
  readonly status: number;
  readonly details?: unknown;
  /** Machine-readable reason the client can branch on, e.g. "EMAIL_NOT_VERIFIED". */
  readonly code?: string;

  constructor(status: number, message: string, details?: unknown, code?: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.details = details;
    this.code = code;
  }
}
