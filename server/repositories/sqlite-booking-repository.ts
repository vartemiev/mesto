import type { DatabaseSync } from 'node:sqlite';
import type { Booking } from '../../shared/types.ts';
import { RepositoryConflictError } from '../errors.ts';
import type { BookingRepository } from '../services/repositories.ts';

export function createSqliteBookingRepository(db: DatabaseSync): BookingRepository {
  return {
    list({ from, to, resourceId }) {
      return db
        .prepare(
          `
        SELECT * FROM bookings WHERE start < ? AND end > ? AND (? IS NULL OR resourceId = ?)
        ORDER BY start, id
      `,
        )
        .all(to, from, resourceId, resourceId) as unknown as Booking[];
    },
    findById(id) {
      return db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as unknown as
        Booking | undefined;
    },
    create({ resourceId, title, organizer, start, end, createdAt }) {
      try {
        const result = db
          .prepare(
            `
          INSERT INTO bookings (resourceId, title, organizer, start, end, createdAt) VALUES (?, ?, ?, ?, ?, ?)
        `,
          )
          .run(resourceId, title, organizer, start, end, createdAt);
        return db
          .prepare('SELECT * FROM bookings WHERE id = ?')
          .get(result.lastInsertRowid) as unknown as Booking;
      } catch (error) {
        if (error instanceof Error && error.message.includes('booking_overlap')) {
          throw new RepositoryConflictError('booking_overlap', { cause: error });
        }
        throw error;
      }
    },
    delete(id) {
      db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
    },
  };
}
