export type ResourceKind = 'room' | 'equipment';

export interface Resource {
  id: number;
  name: string;
  kind: ResourceKind;
  capacity: number;
  location: string;
  description: string;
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

export type ResourceInput = Omit<Resource, 'id'>;
export type BookingInput = Omit<Booking, 'id' | 'createdAt'>;
export const SLOT = 15 * 60 * 1000;
export const MAX_DURATION = 12 * 60 * 60 * 1000;
