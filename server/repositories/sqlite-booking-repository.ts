import type { DatabaseSync } from 'node:sqlite';
import type { Booking } from '../../shared/types.ts';
import { RepositoryConflictError } from '../errors.ts';
import type { BookingRepository } from '../services/repositories.ts';

function isOverlap(error: unknown): boolean {
  return error instanceof Error && error.message.includes('booking_overlap');
}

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
    create({ resourceId, title, organizer, note, start, end, createdAt }) {
      try {
        const result = db
          .prepare(
            `
          INSERT INTO bookings (resourceId, title, organizer, note, start, end, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
          )
          .run(resourceId, title, organizer, note, start, end, createdAt);
        return db
          .prepare('SELECT * FROM bookings WHERE id = ?')
          .get(result.lastInsertRowid) as unknown as Booking;
      } catch (error) {
        if (isOverlap(error)) {
          throw new RepositoryConflictError('booking_overlap', { cause: error });
        }
        throw error;
      }
    },
    createMany(inputs) {
      const insert = db.prepare(
        'INSERT INTO bookings (resourceId, title, organizer, note, start, end, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      const select = db.prepare('SELECT * FROM bookings WHERE id = ?');
      const created: Booking[] = [];
      let index = 0;
      db.exec('BEGIN IMMEDIATE');
      try {
        for (; index < inputs.length; index += 1) {
          const { resourceId, title, organizer, note, start, end, createdAt } = inputs[index];
          const result = insert.run(resourceId, title, organizer, note, start, end, createdAt);
          created.push(select.get(result.lastInsertRowid) as unknown as Booking);
        }
        db.exec('COMMIT');
        return created;
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          /* The original error is more useful than a failed rollback. */
        }
        if (isOverlap(error)) {
          throw new RepositoryConflictError('booking_overlap', { cause: error, index });
        }
        throw error;
      }
    },
    updateNote(id, note, now) {
      // The condition lives in the UPDATE itself, so no other connection can slip in between a
      // check and the write.
      return db
        .prepare('UPDATE bookings SET note = ? WHERE id = ? AND end > ? RETURNING *')
        .get(note, id, now) as unknown as Booking | undefined;
    },
    delete(id) {
      db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
    },
  };
}
