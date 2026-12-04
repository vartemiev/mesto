import { NOTE_MAX } from '../../shared/types.ts';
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

// Управляющие символы (Cc), кроме \n и \t. Регэксп, а не литералы: иначе сработает no-control-regex.
const CONTROL_CHARS = /[^\P{Cc}\n\t]/gu;

// Заметка необязательна. Порядок шагов важен: сначала приведение к тексту и нормализация,
// потом trim и проверка длины, иначе длина считается неверно.
// Не-строки приводятся к тексту по спеке: `null` → "null" (а не «очистить»).
// Длина — String.length (как у остальных полей); SQL CHECK считает символы и мягче сервиса.
export function note(value: unknown): string {
  if (value === undefined) return '';
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  const normalized = raw.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
  if (normalized.length > NOTE_MAX) {
    throw new AppError('validation', `Заметка: не более ${NOTE_MAX} символов.`);
  }
  return normalized;
}

export function positiveId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new AppError('validation', 'Некорректный идентификатор ресурса или бронирования.');
  }
  return value;
}
