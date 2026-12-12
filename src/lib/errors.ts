export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code = 'APPLICATION_ERROR',
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (message = 'Resource not found') => new AppError(404, message, 'NOT_FOUND');
export const unauthorized = (message = 'Authentication required') =>
  new AppError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'Access denied') => new AppError(403, message, 'FORBIDDEN');
export const badRequest = (message: string) => new AppError(400, message, 'BAD_REQUEST');
