import { normalizeNote } from '../../shared/note.ts';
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

// Заметка необязательна. Порядок шагов важен: сначала приведение к тексту и нормализация,
// потом trim и проверка длины, иначе длина считается неверно (всё это внутри normalizeNote).
// Не-строки приводятся к тексту по спеке: `null` → "null" (а не «очистить»).
// Длина — String.length (как у остальных полей); SQL CHECK считает символы и мягче сервиса.
export function note(value: unknown): string {
  if (value === undefined) return '';
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  const normalized = normalizeNote(raw);
  if (normalized.length > NOTE_MAX) {
    throw new AppError('validation', `Заметка: не более ${NOTE_MAX} символов.`);
  }
  return normalized;
}

// Тело PATCH /api/bookings/:id: ровно одно строковое поле note. Остальные поля брони неизменяемы,
// а отсутствие note не трактуется как «очистить» — для этого передают пустую строку.
export function noteUpdate(input: unknown): string {
  const data = object(input);
  const keys = Object.keys(data);
  if (keys.length !== 1 || keys[0] !== 'note') {
    throw new AppError('validation', 'Передайте заметку в поле note. Другие поля изменить нельзя.');
  }
  // В отличие от создания, не-строки не приводятся к тексту: при правке `null` чаще всего значит
  // «очистить», и молча сохранённое слово "null" было бы хуже явной ошибки.
  if (typeof data.note !== 'string') {
    throw new AppError('validation', 'Заметка должна быть строкой.');
  }
  return note(data.note);
}

// Сообщение задаёт вызывающий: у каждого поля свой текст ошибки.
export function integerInRange(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError('validation', message);
  }
  return value;
}

export const INVALID_ID_MESSAGE = 'Некорректный идентификатор ресурса или бронирования.';

export function positiveId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new AppError('validation', INVALID_ID_MESSAGE);
  }
  return value;
}

// Unix-время в миллисекундах: безопасное целое, которое Date способна представить.
export function timestamp(value: unknown, message: string): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    !Number.isFinite(new Date(value).getTime())
  ) {
    throw new AppError('validation', message);
  }
  return value;
}

// Целое из строки query. Принимает только непустую строку; всё, что Number() превращает
// в небезопасное или нецелое число (в том числе NaN), отклоняется с переданным сообщением.
export function queryInteger(value: unknown, message: string): number {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed)) throw new AppError('validation', message);
  return parsed;
}
