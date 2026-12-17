import { SLOT } from '../../shared/types.ts';

export interface Interval {
  start: number;
  end: number;
}

/**
 * Свободные окна внутри `bounds` (полуинтервал [from, to)): без занятых интервалов,
 * без прошедшего времени (до `now`) и без окон короче `minDuration`. Начало окна округляется
 * вверх до сетки `SLOT`.
 * Результат отсортирован, окна не пересекаются; входной массив не изменяется.
 */
export function freeSlots(
  bookings: Interval[],
  bounds: [number, number],
  now: number,
  minDuration: number = SLOT,
): Interval[] {
  const [from, to] = bounds;
  const sorted = [...bookings].sort((a, b) => a.start - b.start);
  const result: Interval[] = [];
  const push = (start: number, end: number) => {
    // Старт брони кратен SLOT и не в прошлом: отсекаем прошедшее время и округляем вверх до сетки.
    const clipped = Math.ceil(Math.max(start, now) / SLOT) * SLOT;
    if (end > clipped && end - clipped >= minDuration) result.push({ start: clipped, end });
  };

  let cursor = from;
  for (const booking of sorted) {
    if (booking.start > cursor) push(cursor, Math.min(booking.start, to));
    cursor = Math.max(cursor, booking.end);
    if (cursor >= to) return result;
  }
  push(cursor, to);
  return result;
}
