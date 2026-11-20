import type { Booking, Resource } from '../../../shared/types.ts';
import { dayBounds } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { BookingRow } from './BookingRow.tsx';

export function BookingList({
  day,
  resources,
  visibleResources,
  visibleBookings,
  now,
  onCreate,
  onSelect,
}: {
  day: string;
  resources: Resource[];
  visibleResources: Resource[];
  visibleBookings: Booking[];
  now: number;
  onCreate: (resourceId: number) => void;
  onSelect: (booking: Booking) => void;
}) {
  const [from] = dayBounds(day);
  return (
    <section className="day-bookings">
      <div className="panel-heading">
        <div className="section-title">
          <h2>Планы на день</h2>
          <span className="count-pill">{visibleBookings.length}</span>
        </div>
        <span className="muted">
          {new Date(from).toLocaleDateString('ru-RU', { weekday: 'long' })}
        </span>
      </div>
      {!visibleBookings.length ? (
        <div className="plans-empty">
          <span className="empty-icon">
            <Icon name="calendar" size={25} />
          </span>
          <div>
            <h3>
              {visibleResources.length ? 'Пока никаких встреч' : 'Нет встреч по выбранным фильтрам'}
            </h3>
            <p>
              {visibleResources.length
                ? 'Свободное расписание — хорошее начало для новых планов.'
                : 'Сбросьте фильтры, чтобы увидеть остальные бронирования.'}
            </p>
          </div>
          {visibleResources.length > 0 && (
            <button className="text-button" onClick={() => onCreate(visibleResources[0].id)}>
              Создать бронирование
              <Icon name="plus" size={16} />
            </button>
          )}
        </div>
      ) : (
        <div className="booking-list">
          {visibleBookings.map((booking) => (
            <BookingRow
              key={booking.id}
              booking={booking}
              resource={resources.find((item) => item.id === booking.resourceId)}
              now={now}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </section>
  );
}
