import type { Booking, Resource } from '../../../shared/types.ts';
import { dateKey, dayBounds } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';

export function ScheduleStats({
  day,
  now,
  resources,
  bookings,
  loading,
}: {
  day: string;
  now: number;
  resources: Resource[];
  bookings: Booking[];
  loading: boolean;
}) {
  const isToday = day === dateKey(now);
  const occupied = new Set(
    bookings
      .filter((booking) => booking.start <= now && booking.end > now)
      .map((booking) => booking.resourceId),
  );
  const [from, to] = dayBounds(day);
  const bookedHours =
    bookings.reduce(
      (sum, booking) => sum + Math.min(to, booking.end) - Math.max(from, booking.start),
      0,
    ) / 3600000;
  return (
    <section className="stats" aria-label="Статистика за выбранный день">
      <div className="stat-card">
        <span className="stat-icon">
          <Icon name="layers" />
        </span>
        <div>
          <span>Ресурсов в офисе</span>
          <strong>
            {loading ? '—' : resources.length}
            <small>для ваших идей</small>
          </strong>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon warm">
          <Icon name="calendar" />
        </span>
        <div>
          <span>Бронирований на день</span>
          <strong>
            {loading ? '—' : bookings.length}
            <small>
              {loading
                ? ''
                : `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(bookedHours)} ч запланировано`}
            </small>
          </strong>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon lavender">
          <Icon name={isToday ? 'check' : 'clock'} />
        </span>
        <div>
          <span>{isToday ? 'Свободно сейчас' : 'Дата в расписании'}</span>
          <strong>
            {loading ? '—' : isToday ? resources.length - occupied.size : new Date(from).getDate()}
            <small>
              {isToday
                ? 'можно занимать'
                : new Date(from).toLocaleDateString('ru-RU', { month: 'long' })}
            </small>
          </strong>
        </div>
      </div>
    </section>
  );
}
