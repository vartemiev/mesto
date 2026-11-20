import type { Booking, Resource, ResourceInput } from '../../shared/types.ts';

export interface ResourceRepository {
  list(): Resource[];
  findById(id: number): Resource | undefined;
  create(input: ResourceInput): Resource;
}

export interface BookingRepository {
  list(interval: { from: number; to: number; resourceId: number | null }): Booking[];
  findById(id: number): Booking | undefined;
  create(input: Omit<Booking, 'id'>): Booking;
  delete(id: number): void;
}
