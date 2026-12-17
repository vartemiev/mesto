import {
  MAX_DURATION,
  MAX_SERIES,
  MIN_SERIES,
  ORGANIZER_MAX,
  SLOT,
  TITLE_MAX,
  WEEK,
} from '../../shared/types.ts';
import { AppError, mapConflict } from '../errors.ts';
import type { BookingRepository, ResourceRepository } from './repositories.ts';
import {
  INVALID_ID_MESSAGE,
  integerInRange,
  note as parseNote,
  noteUpdate,
  object,
  positiveId,
  queryInteger,
  text,
  timestamp,
} from './validation.ts';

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
    const timestampMessage = 'Передайте корректные начало и конец в миллисекундах Unix.';
    const start = timestamp(data.start, timestampMessage);
    const end = timestamp(data.end, timestampMessage);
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
      const intervalMessage = 'Укажите from и to в миллисекундах Unix: интервал до 32 дней.';
      const start = queryInteger(from, intervalMessage);
      const end = queryInteger(to, intervalMessage);
      if (end <= start || end - start > 32 * 86400000) {
        throw new AppError('validation', intervalMessage);
      }
      const id =
        resourceId === undefined ? null : positiveId(queryInteger(resourceId, INVALID_ID_MESSAGE));
      return bookings.list({ from: start, to: end, resourceId: id });
    },
    create(input: unknown, now = Date.now()) {
      const { resourceId, title, organizer, note, start, end } = parseBooking(object(input), now);
      assertBookable(resourceId);
      return mapConflict(
        () =>
          bookings.create({
            resourceId,
            title,
            organizer,
            note,
            start,
            end,
            createdAt: now,
          }),
        () => 'Это время уже занято. Выберите другой интервал или ресурс.',
      );
    },
    createSeries(input: unknown, now = Date.now()) {
      const data = object(input);
      const base = parseBooking(data, now);
      const count = integerInRange(
        data.count,
        MIN_SERIES,
        MAX_SERIES,
        `Количество встреч в серии — от ${MIN_SERIES} до ${MAX_SERIES}.`,
      );
      assertBookable(base.resourceId);
      const items = Array.from({ length: count }, (_, i) => ({
        ...base,
        start: base.start + i * WEEK,
        end: base.end + i * WEEK,
        createdAt: now,
      }));
      return mapConflict(
        () => bookings.createMany(items),
        (error) =>
          `Встреча ${(error.index ?? 0) + 1} из ${count} пересекается с существующим бронированием. Серия не создана.`,
      );
    },
    cancel(id: unknown, now = Date.now()) {
      const booking = bookings.findById(positiveId(id));
      if (!booking) throw new AppError('notFound', 'Бронирование не найдено.');
      if (booking.end <= now)
        throw new AppError('validation', 'Завершённую встречу нельзя отменить.');
      bookings.delete(booking.id);
    },
    // Меняет только заметку одной брони (без остальных встреч серии). Тело проверяется до поиска
    // брони, как поля при создании проверяются до ресурса.
    updateNote(id: unknown, input: unknown, now = Date.now()) {
      const bookingId = positiveId(id);
      const note = noteUpdate(input);
      const booking = bookings.findById(bookingId);
      if (!booking) throw new AppError('notFound', 'Бронирование не найдено.');
      if (booking.end <= now) {
        throw new AppError('validation', 'Завершённую встречу нельзя изменить.');
      }
      // undefined — бронь удалили между чтением и записью.
      const updated = bookings.updateNote(booking.id, note);
      if (!updated) throw new AppError('notFound', 'Бронирование не найдено.');
      return updated;
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
