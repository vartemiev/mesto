import type { ArchiveFilter, Booking, Resource, ResourceInput } from '../../shared/types.ts';

export interface ResourceRepository {
  list(archived: ArchiveFilter): Resource[];
  findById(id: number): Resource | undefined;
  create(input: ResourceInput): Resource;
  setArchived(id: number, archived: boolean): Resource | undefined;
}

export interface BookingRepository {
  list(interval: { from: number; to: number; resourceId: number | null }): Booking[];
  findById(id: number): Booking | undefined;
  create(input: Omit<Booking, 'id'>): Booking;
  // Atomic: creates every booking or none. Overlap throws RepositoryConflictError with `index`.
  createMany(inputs: Omit<Booking, 'id'>[]): Booking[];
  // Atomic: updates only a booking that has not ended by `now`; otherwise returns undefined.
  updateNote(id: number, note: string, now: number): Booking | undefined;
  delete(id: number): void;
}
