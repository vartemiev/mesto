import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { MAX_DURATION, MAX_SERIES, MIN_SERIES, NOTE_MAX, SLOT } from '../../../shared/types.ts';
import type { Booking, Resource } from '../../../shared/types.ts';
import { api, errorMessage } from '../../lib/api.ts';
import { duration, inputTime, nextSlot, seriesDates, seriesLabel } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { Modal } from '../../components/ui/Modal.tsx';

export function BookingForm({
  resources,
  initial,
  onClose,
  onSaved,
}: {
  resources: Resource[];
  initial: { resourceId?: number; start: number };
  onClose: () => void;
  onSaved: (bookings: Booking[]) => void;
}) {
  const [resourceId, setResourceId] = useState(initial.resourceId || resources[0]?.id || 0);
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState(() => {
    try {
      return localStorage.getItem('mesto-organizer') || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState('');
  const [start, setStart] = useState(() => inputTime(initial.start));
  const [end, setEnd] = useState(() => inputTime(initial.start + 3600000));
  const [repeat, setRepeat] = useState(false);
  const [count, setCount] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const startMs = new Date(start).getTime();
  const endMs = new Date(end).getTime();
  const noteLeft = NOTE_MAX - note.trim().length;
  const resource = resources.find((item) => item.id === resourceId);
  const countValid = Number.isInteger(count) && count >= MIN_SERIES && count <= MAX_SERIES;
  const validInterval = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
  const preview = useMemo(
    () =>
      repeat && countValid && validInterval ? seriesLabel(seriesDates(startMs, endMs, count)) : '',
    [repeat, countValid, validInterval, startMs, endMs, count],
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (startMs < Date.now()) {
      setError('Выберите время в будущем.');
      return;
    }
    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      endMs <= startMs ||
      endMs - startMs > MAX_DURATION
    ) {
      setError('Длительность бронирования — от 15 минут до 12 часов.');
      return;
    }
    if (startMs % SLOT || endMs % SLOT) {
      setError('Выберите время с шагом 15 минут.');
      return;
    }
    if (noteLeft < 0) {
      setError(`Заметка: не более ${NOTE_MAX} символов.`);
      return;
    }
    if (repeat && !countValid) {
      setError(`Количество встреч в серии — от ${MIN_SERIES} до ${MAX_SERIES}.`);
      return;
    }
    setBusy(true);
    try {
      const payload = { resourceId, title, organizer, note, start: startMs, end: endMs };
      const saved = repeat
        ? await api<Booking[]>('/bookings/series', {
            method: 'POST',
            body: JSON.stringify({ ...payload, count }),
          })
        : [await api<Booking>('/bookings', { method: 'POST', body: JSON.stringify(payload) })];
      try {
        localStorage.setItem('mesto-organizer', organizer.trim());
      } catch {
        /* Storage is optional. */
      }
      onSaved(saved);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Новое бронирование"
      subtitle="Всё необходимое для вашей следующей встречи."
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="form">
        <fieldset disabled={busy}>
          <label>
            Ресурс
            <select
              value={resourceId}
              onChange={(event) => setResourceId(Number(event.target.value))}
              required
            >
              {resources.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.kind === 'room' ? `${item.capacity} мест` : 'оборудование'}
                </option>
              ))}
            </select>
          </label>
          {resource && (
            <p className="field-hint">
              <Icon name="pin" size={14} />
              {resource.location}
            </p>
          )}
          <label>
            Название встречи
            <input
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Например, планирование недели"
              maxLength={80}
              required
            />
          </label>
          <label>
            Организатор
            <input
              value={organizer}
              onChange={(event) => setOrganizer(event.target.value)}
              placeholder="Как вас зовут?"
              maxLength={60}
              required
            />
          </label>
          <label>
            Заметка
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Например, нужен проектор и маркеры"
              rows={3}
              aria-invalid={noteLeft < 0}
              aria-describedby="note-counter"
            />
            <span
              id="note-counter"
              className={noteLeft < 0 ? 'field-counter field-counter-error' : 'field-counter'}
            >
              осталось {noteLeft}
            </span>
          </label>
          <div className="form-row">
            <label>
              Начало
              <input
                type="datetime-local"
                step={900}
                min={inputTime(nextSlot())}
                value={start}
                required
                onChange={(event) => {
                  const value = event.target.value;
                  const next = new Date(value).getTime();
                  if (Number.isFinite(next))
                    setEnd(
                      inputTime(
                        next + Math.max(SLOT, Math.min(endMs - startMs || 3600000, MAX_DURATION)),
                      ),
                    );
                  setStart(value);
                }}
              />
            </label>
            <label>
              Окончание
              <input
                type="datetime-local"
                step={900}
                min={start ? inputTime(startMs + SLOT) : undefined}
                value={end}
                onChange={(event) => setEnd(event.target.value)}
                required
              />
            </label>
          </div>
          <p className="form-note">
            <Icon name="clock" size={16} />
            {endMs > startMs ? duration(startMs, endMs) : 'Выберите интервал'}
            <span>·</span>
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </p>
          <label className="form-check">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(event) => setRepeat(event.target.checked)}
            />
            Повторять каждую неделю
          </label>
          {repeat && (
            <label>
              Количество встреч
              <input
                type="number"
                min={MIN_SERIES}
                max={MAX_SERIES}
                step={1}
                value={Number.isNaN(count) ? '' : count}
                onChange={(event) => setCount(event.target.valueAsNumber)}
                required
              />
            </label>
          )}
          {preview && (
            <p className="series-preview">
              <Icon name="clock" size={16} />
              {preview}
            </p>
          )}
        </fieldset>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button className="button primary" disabled={busy || !resources.length || noteLeft < 0}>
            {busy ? 'Бронируем…' : 'Забронировать'}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
