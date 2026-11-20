import { useEffect, useRef } from 'react';
import { SLOT } from '../../../shared/types.ts';
import type { Booking, Resource } from '../../../shared/types.ts';
import { dayBounds, time } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';

export function Timeline({
  day,
  resources,
  bookings,
  now,
  onCreate,
  onSelect,
}: {
  day: string;
  resources: Resource[];
  bookings: Booking[];
  now: number;
  onCreate: (resourceId: number, start?: number) => void;
  onSelect: (booking: Booking) => void;
}) {
  const [from, to] = dayBounds(day);
  const length = to - from;
  const hours = Array.from(
    { length: Math.ceil(length / 3600000) },
    (_, index) => from + index * 3600000,
  );
  const slots = Array.from({ length: length / SLOT }, (_, index) => from + index * SLOT);
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasResources = resources.length > 0;
  useEffect(() => {
    const morning = new Date(`${day}T08:00`).getTime();
    if (scrollRef.current) scrollRef.current.scrollLeft = ((morning - from) / 3600000) * 64;
  }, [day, from, hasResources]);

  return (
    <div className="timeline-scroll" ref={scrollRef} aria-label="Расписание ресурсов на день">
      <div className="timeline-inner" style={{ width: 190 + hours.length * 64 }}>
        <div className="timeline-row timeline-head">
          <div className="resource-cell">
            РЕСУРС <span>{resources.length}</span>
          </div>
          <div className="timeline-lane">
            {hours.map((hour) => (
              <span
                key={hour}
                className="hour-label"
                style={{ left: `${((hour - from) / length) * 100}%` }}
              >
                {time(hour)}
              </span>
            ))}
          </div>
        </div>
        {resources.map((resource, index) => (
          <div className="timeline-row" key={resource.id}>
            <div className="resource-cell">
              <span className={`resource-icon tone-${index % 4}`}>
                <Icon name={resource.kind === 'room' ? 'room' : 'equipment'} size={19} />
              </span>
              <div>
                <button
                  className="resource-name"
                  onClick={() => onCreate(resource.id)}
                  disabled={to <= now}
                  title={`Забронировать: ${resource.name}`}
                >
                  {resource.name}
                </button>
                <small>
                  {resource.kind === 'room' ? `${resource.capacity} мест` : 'Оборудование'}
                </small>
              </div>
            </div>
            <div className="timeline-lane">
              {slots.map((slot, i) => (
                <button
                  key={slot}
                  tabIndex={-1}
                  className={`grid-slot ${i % 4 === 3 ? 'hour-end' : ''}`}
                  disabled={slot < now}
                  aria-label={`${resource.name}, ${time(slot)}: забронировать`}
                  onClick={() => onCreate(resource.id, slot)}
                >
                  <span>+</span>
                </button>
              ))}
              {bookings
                .filter((booking) => booking.resourceId === resource.id)
                .map((booking) => (
                  <button
                    key={booking.id}
                    className={`event tone-${index % 4} ${booking.end <= now ? 'past' : ''}`}
                    style={{
                      left: `${(Math.max(0, booking.start - from) / length) * 100}%`,
                      width: `calc(${((Math.min(to, booking.end) - Math.max(from, booking.start)) / length) * 100}% - 3px)`,
                    }}
                    onClick={() => onSelect(booking)}
                    title={`${booking.title} · ${time(booking.start)}–${time(booking.end)} · ${booking.organizer}`}
                  >
                    <strong>{booking.title}</strong>
                    <span>
                      {time(booking.start)}–{time(booking.end)}
                    </span>
                  </button>
                ))}
              {now > from && now < to && (
                <div className="now-line" style={{ left: `${((now - from) / length) * 100}%` }} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
