import { MAX_DURATION, SLOT } from '../../shared/types.ts';
import { AppError, RepositoryConflictError } from '../errors.ts';
import type { BookingRepository, ResourceRepository } from './repositories.ts';
import { object, positiveId, text } from './validation.ts';

export function createBookingService(
  bookings: BookingRepository,
  resources: Pick<ResourceRepository, 'findById'>,
) {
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
      const data = object(input);
      const resourceId = positiveId(data.resourceId);
      const title = text(data.title, 'Название встречи', 80);
      const organizer = text(data.organizer, 'Организатор', 60);
      const { start, end } = data;
      if (
        typeof start !== 'number' ||
        typeof end !== 'number' ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        !Number.isFinite(new Date(start).getTime()) ||
        !Number.isFinite(new Date(end).getTime())
      ) {
        throw new AppError(
          'validation',
          'Передайте корректные начало и конец в миллисекундах Unix.',
        );
      }
      if (start % SLOT !== 0 || end % SLOT !== 0) {
        throw new AppError('validation', 'Выберите время с шагом 15 минут.');
      }
      if (end <= start || end - start > MAX_DURATION) {
        throw new AppError('validation', 'Длительность бронирования — от 15 минут до 12 часов.');
      }
      if (start < now) throw new AppError('validation', 'Нельзя забронировать время в прошлом.');
      if (!resources.findById(resourceId)) throw new AppError('notFound', 'Ресурс не найден.');
      try {
        return bookings.create({ resourceId, title, organizer, start, end, createdAt: now });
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
