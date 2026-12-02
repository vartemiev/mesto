export type ResourceKind = 'room' | 'equipment';

export interface Resource {
  id: number;
  name: string;
  kind: ResourceKind;
  capacity: number;
  location: string;
  description: string;
  archived: boolean;
}

export interface Booking {
  id: number;
  resourceId: number;
  title: string;
  organizer: string;
  start: number;
  end: number;
  createdAt: number;
}

export type ResourceInput = Omit<Resource, 'id' | 'archived'>;
export type ArchiveFilter = 'false' | 'true' | 'all';
export type BookingInput = Omit<Booking, 'id' | 'createdAt'>;
export type SeriesInput = BookingInput & { count: number };
export const SLOT = 15 * 60 * 1000;
export const MAX_DURATION = 12 * 60 * 60 * 1000;
export const WEEK = 7 * 24 * 60 * 60 * 1000;
export const MIN_SERIES = 2;
export const MAX_SERIES = 8;
