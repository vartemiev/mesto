import { dateKey, dateLabel, shiftDay } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';

export function DateControls({
  day,
  onDayChange,
}: {
  day: string;
  onDayChange: (day: string) => void;
}) {
  return (
    <>
      <button className="button today-button" onClick={() => onDayChange(dateKey())}>
        Сегодня
      </button>
      <div className="date-stepper">
        <button
          className="icon-button"
          aria-label="Предыдущий день"
          onClick={() => onDayChange(shiftDay(day, -1))}
        >
          <Icon name="arrow" size={16} className="flipped" />
        </button>
        <label className="date-label">
          <Icon name="calendar" size={16} />
          <span>{dateLabel(day)}</span>
          <input
            type="date"
            value={day}
            aria-label="Дата расписания"
            onChange={(event) => {
              if (event.target.value && /^\d{4}-\d{2}-\d{2}$/.test(event.target.value))
                onDayChange(event.target.value);
            }}
          />
        </label>
        <button
          className="icon-button"
          aria-label="Следующий день"
          onClick={() => onDayChange(shiftDay(day, 1))}
        >
          <Icon name="arrow" size={16} />
        </button>
      </div>
    </>
  );
}
