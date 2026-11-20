import { SLOT } from '../../shared/types.ts';

const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(value: number | Date = new Date()): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayBounds(day: string): [number, number] {
  const date = new Date(`${day}T00:00`);
  const start = date.getTime();
  date.setDate(date.getDate() + 1);
  return [start, date.getTime()];
}

export function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T12:00`);
  date.setDate(date.getDate() + offset);
  return dateKey(date);
}

export function inputTime(value: number): string {
  const date = new Date(value);
  return `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function time(value: number): string {
  return new Date(value).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function dateLabel(day: string): string {
  return new Date(`${day}T12:00`).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function nextSlot(): number {
  return Math.ceil((Date.now() + 1000) / SLOT) * SLOT;
}

export function duration(start: number, end: number): string {
  const minutes = Math.round((end - start) / 60000);
  return [
    minutes >= 60 ? `${Math.floor(minutes / 60)} ч` : '',
    minutes % 60 ? `${minutes % 60} мин` : '',
  ]
    .filter(Boolean)
    .join(' ');
}
