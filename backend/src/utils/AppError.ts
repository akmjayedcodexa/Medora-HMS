export interface ErrorDetail {
  field?: string;
  message: string;
}

/**
 * Operational error with an HTTP status, a stable machine-readable code and
 * optional field details. The error handler serialises this consistently.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Error.captureStackTrace(this, AppError);
  }

  static badRequest(message: string, code = 'BAD_REQUEST', details?: ErrorDetail[]): AppError {
    return new AppError(400, code, message, details);
  }

  static unauthorized(message = 'Authentication is required.', code = 'UNAUTHORIZED'): AppError {
    return new AppError(401, code, message);
  }

  static forbidden(message = 'You do not have permission to perform this action.', code = 'FORBIDDEN'): AppError {
    return new AppError(403, code, message);
  }

  static notFound(resource: string): AppError {
    return new AppError(404, 'NOT_FOUND', `${resource} was not found.`);
  }

  static conflict(message: string, code = 'CONFLICT', details?: ErrorDetail[]): AppError {
    return new AppError(409, code, message, details);
  }

  static unprocessable(message: string, details?: ErrorDetail[], code = 'VALIDATION_ERROR'): AppError {
    return new AppError(422, code, message, details);
  }
}
