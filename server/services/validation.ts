import { AppError } from '../errors.ts';

export function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError('validation', 'Ожидается JSON-объект.');
  }
  return input as Record<string, unknown>;
}

export function text(value: unknown, label: string, max: number, optional = false): string {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > max) {
    throw new AppError(
      'validation',
      `${label}: ${optional ? 'не более' : 'от 1 до'} ${max} символов.`,
    );
  }
  return value.trim();
}

export function positiveId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new AppError('validation', 'Некорректный идентификатор ресурса или бронирования.');
  }
  return value;
}
