import type { Booking, Resource } from '../../../shared/types.ts';
import { dateKey, duration, time } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';

export function BookingRow({
  booking,
  resource,
  now,
  onSelect,
}: {
  booking: Booking;
  resource?: Resource;
  now: number;
  onSelect: (booking: Booking) => void;
}) {
  const status =
    booking.end <= now ? 'Завершено' : booking.start <= now ? 'Сейчас' : 'Запланировано';
  return (
    <button className="booking-row" onClick={() => onSelect(booking)}>
      <div className="booking-time">
        <strong>{time(booking.start)}</strong>
        <small>
          {time(booking.end)}
          {dateKey(booking.end) !== dateKey(booking.start) && ' +1 день'}
        </small>
      </div>
      <div className="booking-row-title">
        <strong>{booking.title}</strong>
        <small>
          {resource?.name} · {booking.organizer}
        </small>
      </div>
      <span className="booking-duration">{duration(booking.start, booking.end)}</span>
      <span
        className={`status-badge ${booking.end <= now ? 'ended' : booking.start <= now ? 'live' : ''}`}
      >
        {status}
      </span>
      <Icon name="arrow" size={16} />
    </button>
  );
}
