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
  // Returns the updated booking, or undefined when no row has this id.
  updateNote(id: number, note: string): Booking | undefined;
  delete(id: number): void;
}
