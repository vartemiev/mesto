import { SLOT } from '../../shared/types.ts';

export interface Interval {
  start: number;
  end: number;
}

// Стаб для TDD: бросает ошибку, чтобы каждый тест падал на утверждении, а не на импорте
// (и чтобы ни один тест не проходил случайно на пустом результате).
export function freeSlots(
  bookings: Interval[],
  bounds: [number, number],
  now: number,
  minDuration: number = SLOT,
): Interval[] {
  void [bookings, bounds, now, minDuration];
  throw new Error('freeSlots не реализована');
}
