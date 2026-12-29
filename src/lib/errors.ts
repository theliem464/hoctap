export interface ErrorDetail {
  path: string;
  message: string;
}

export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: ErrorDetail[];

  constructor(code: string, message: string, status: number, details?: ErrorDetail[]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export const err = {
  badRequest: (message = 'Yêu cầu không hợp lệ.') => new AppError('BAD_REQUEST', message, 400),
  validation: (details: ErrorDetail[], message = 'Dữ liệu gửi lên không hợp lệ.') =>
    new AppError('VALIDATION_ERROR', message, 422, details),
  unauthenticated: (message = 'Bạn cần đăng nhập để thực hiện thao tác này.') =>
    new AppError('UNAUTHENTICATED', message, 401),
  forbidden: (message = 'Bạn không có quyền thực hiện thao tác này.') =>
    new AppError('FORBIDDEN', message, 403),
  notFound: (message = 'Không tìm thấy nội dung hoặc bạn không có quyền xem.') =>
    new AppError('NOT_FOUND', message, 404),
  conflict: (code: string, message: string) => new AppError(code, message, 409),
  gone: (code: string, message: string) => new AppError(code, message, 410),
  tooLarge: (code: string, message: string) => new AppError(code, message, 413),
  unsupported: (code: string, message: string) => new AppError(code, message, 415),
  rateLimited: (message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.') =>
    new AppError('RATE_LIMITED', message, 429),
  internal: (message = 'Đã có lỗi xảy ra phía máy chủ. Vui lòng thử lại.') =>
    new AppError('INTERNAL_ERROR', message, 500),
};

export function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}
