import {
  MAX_DURATION,
  MAX_SERIES,
  MIN_SERIES,
  ORGANIZER_MAX,
  SLOT,
  TITLE_MAX,
  WEEK,
} from '../../shared/types.ts';
import { AppError, RepositoryConflictError } from '../errors.ts';
import type { BookingRepository, ResourceRepository } from './repositories.ts';
import { note as parseNote, object, positiveId, text } from './validation.ts';

export function createBookingService(
  bookings: BookingRepository,
  resources: Pick<ResourceRepository, 'findById'>,
) {
  // Shared by single bookings and series, so both report identical validation errors.
  function parseBooking(data: Record<string, unknown>, now: number) {
    const resourceId = positiveId(data.resourceId);
    const title = text(data.title, 'Название встречи', TITLE_MAX);
    const organizer = text(data.organizer, 'Организатор', ORGANIZER_MAX);
    const note = parseNote(data.note);
    const { start, end } = data;
    if (
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      !Number.isFinite(new Date(start).getTime()) ||
      !Number.isFinite(new Date(end).getTime())
    ) {
      throw new AppError('validation', 'Передайте корректные начало и конец в миллисекундах Unix.');
    }
    if (start % SLOT !== 0 || end % SLOT !== 0) {
      throw new AppError('validation', 'Выберите время с шагом 15 минут.');
    }
    if (end <= start || end - start > MAX_DURATION) {
      throw new AppError('validation', 'Длительность бронирования — от 15 минут до 12 часов.');
    }
    if (start < now) throw new AppError('validation', 'Нельзя забронировать время в прошлом.');
    return { resourceId, title, organizer, note, start, end };
  }

  // Runs after field validation: invalid input reports 400 even for archived resources.
  function assertBookable(resourceId: number) {
    const resource = resources.findById(resourceId);
    if (!resource) throw new AppError('notFound', 'Ресурс не найден.');
    if (resource.archived) {
      throw new AppError('conflict', 'Ресурс в архиве. Новые бронирования недоступны.');
    }
  }

  return {
    list(query: { from?: unknown; to?: unknown; resourceId?: unknown }) {
      const { from, to, resourceId } = query;
      const start = typeof from === 'string' && from.trim() ? Number(from) : NaN;
      const end = typeof to === 'string' && to.trim() ? Number(to) : NaN;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        end <= start ||
        end - start > 32 * 86400000
      ) {
        throw new AppError(
          'validation',
          'Укажите from и to в миллисекундах Unix: интервал до 32 дней.',
        );
      }
      const id =
        resourceId === undefined
          ? null
          : positiveId(typeof resourceId === 'string' ? Number(resourceId) : NaN);
      return bookings.list({ from: start, to: end, resourceId: id });
    },
    create(input: unknown, now = Date.now()) {
      const { resourceId, title, organizer, note, start, end } = parseBooking(object(input), now);
      assertBookable(resourceId);
      try {
        return bookings.create({
          resourceId,
          title,
          organizer,
          note,
          start,
          end,
          createdAt: now,
        });
      } catch (error) {
        if (error instanceof RepositoryConflictError) {
          throw new AppError(
            'conflict',
            'Это время уже занято. Выберите другой интервал или ресурс.',
          );
        }
        throw error;
      }
    },
    createSeries(input: unknown, now = Date.now()) {
      const data = object(input);
      const base = parseBooking(data, now);
      const { count } = data;
      if (
        typeof count !== 'number' ||
        !Number.isInteger(count) ||
        count < MIN_SERIES ||
        count > MAX_SERIES
      ) {
        throw new AppError(
          'validation',
          `Количество встреч в серии — от ${MIN_SERIES} до ${MAX_SERIES}.`,
        );
      }
      assertBookable(base.resourceId);
      const items = Array.from({ length: count }, (_, i) => ({
        ...base,
        start: base.start + i * WEEK,
        end: base.end + i * WEEK,
        createdAt: now,
      }));
      try {
        return bookings.createMany(items);
      } catch (error) {
        if (error instanceof RepositoryConflictError) {
          throw new AppError(
            'conflict',
            `Встреча ${(error.index ?? 0) + 1} из ${count} пересекается с существующим бронированием. Серия не создана.`,
          );
        }
        throw error;
      }
    },
    cancel(id: unknown, now = Date.now()) {
      const booking = bookings.findById(positiveId(id));
      if (!booking) throw new AppError('notFound', 'Бронирование не найдено.');
      if (booking.end <= now)
        throw new AppError('validation', 'Завершённую встречу нельзя отменить.');
      bookings.delete(booking.id);
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
