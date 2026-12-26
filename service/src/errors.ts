export type ErrorCode =
  | 'VALIDATION_ERROR' | 'UNAUTHORISED' | 'EMAIL_IN_USE' | 'OPERATION_NOT_FOUND'
  | 'OPERATION_ID_REUSED' | 'RATES_UNAVAILABLE' | 'NOT_FOUND' | 'TOO_MANY_ATTEMPTS' | 'SERVER_ERROR';

/** An error that the client is allowed to see. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: ErrorCode, message: string) {
    super(message);
  }
}
