export type ErrorCode = 'validation' | 'notFound' | 'conflict';

export class AppError extends Error {
  code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// Repositories translate storage-specific conflicts; services supply user-facing messages.
export class RepositoryConflictError extends Error {
  // Zero-based position of the conflicting item when several bookings are created at once.
  index?: number;

  constructor(message: string, options?: ErrorOptions & { index?: number }) {
    super(message, options);
    this.index = options?.index;
  }
}

// Единое правило «конфликт репозитория = 409»: переводит только RepositoryConflictError,
// любые другие ошибки пробрасывает без изменений. Синхронный: репозитории работают на DatabaseSync.
export function mapConflict<T>(
  fn: () => T,
  toMessage: (error: RepositoryConflictError) => string,
): T {
  try {
    return fn();
  } catch (error) {
    if (error instanceof RepositoryConflictError) {
      throw new AppError('conflict', toMessage(error));
    }
    throw error;
  }
}
