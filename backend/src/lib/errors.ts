export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly detail?: string | string[],
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function badRequest(message: string, code = "BAD_REQUEST"): AppError {
  return new AppError(400, code, message);
}

export function unauthorized(message = "Authentication required"): AppError {
  return new AppError(401, "UNAUTHORIZED", message);
}

export function forbidden(message = "You do not have permission to do that"): AppError {
  return new AppError(403, "FORBIDDEN", message);
}

export function notFound(message = "Not found"): AppError {
  return new AppError(404, "NOT_FOUND", message);
}

export function conflict(message: string, code = "CONFLICT"): AppError {
  return new AppError(409, code, message);
}

export function unprocessable(message: string): AppError {
  return new AppError(422, "UNPROCESSABLE_ENTITY", message);
}
