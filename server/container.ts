import type { DatabaseSync } from 'node:sqlite';
import { createSqliteBookingRepository } from './repositories/sqlite-booking-repository.ts';
import { createSqliteResourceRepository } from './repositories/sqlite-resource-repository.ts';
import { createBookingService } from './services/booking-service.ts';
import { createResourceService } from './services/resource-service.ts';

export function createServices(db: DatabaseSync) {
  const resources = createSqliteResourceRepository(db);
  const bookings = createSqliteBookingRepository(db);
  return {
    resources: createResourceService(resources),
    bookings: createBookingService(bookings, resources),
  };
}

export type Services = ReturnType<typeof createServices>;
