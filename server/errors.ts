export type ErrorCode = 'validation' | 'notFound' | 'conflict';

export class AppError extends Error {
  code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// Repositories translate storage-specific conflicts; services supply user-facing messages.
export class RepositoryConflictError extends Error {}
