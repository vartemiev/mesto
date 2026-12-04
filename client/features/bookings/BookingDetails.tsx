import { useState } from 'react';
import type { Booking, Resource } from '../../../shared/types.ts';
import { api, errorMessage } from '../../lib/api.ts';
import { dateKey, duration, inputTime } from '../../lib/date.ts';
import { Icon } from '../../components/ui/Icon.tsx';
import { Modal } from '../../components/ui/Modal.tsx';

export function BookingDetails({
  booking,
  now,
  resource,
  onClose,
  onCancelled,
}: {
  booking: Booking;
  now: number;
  resource?: Resource;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function cancel() {
    setBusy(true);
    try {
      await api<void>(`/bookings/${booking.id}`, { method: 'DELETE' });
      onCancelled();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  const finished = booking.end <= now;
  return (
    <Modal title={booking.title} subtitle={resource?.name} onClose={onClose} busy={busy}>
      <dl className="booking-details">
        <div>
          <dt>
            <Icon name="calendar" />
            Дата
          </dt>
          <dd>
            {new Date(booking.start).toLocaleDateString('ru-RU', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </dd>
        </div>
        <div>
          <dt>
            <Icon name="clock" />
            Время
          </dt>
          <dd>
            {inputTime(booking.start).slice(11)} — {inputTime(booking.end).slice(11)}
            {dateKey(booking.start) !== dateKey(booking.end) &&
              `, до ${new Date(booking.end).toLocaleDateString('ru-RU')}`}
            <small>
              {duration(booking.start, booking.end)} ·{' '}
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </small>
          </dd>
        </div>
        <div>
          <dt>
            <Icon name="users" />
            Организатор
          </dt>
          <dd>{booking.organizer}</dd>
        </div>
        {booking.note && (
          <div>
            <dt>
              <Icon name="layers" />
              Заметка
            </dt>
            {/* Только текст: не использовать dangerouslySetInnerHTML — заметка вводится пользователем (XSS). */}
            <dd className="booking-note">{booking.note}</dd>
          </div>
        )}
        {resource && (
          <div>
            <dt>
              <Icon name="pin" />
              Расположение
            </dt>
            <dd>{resource.location}</dd>
          </div>
        )}
      </dl>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {confirm && (
        <p className="cancel-note">
          Отменить бронирование? Это время сразу станет доступно другим.
        </p>
      )}
      <div className="modal-footer">
        {!finished && (
          <button
            className="button danger"
            disabled={busy}
            onClick={() => (confirm ? void cancel() : setConfirm(true))}
          >
            {busy ? 'Отменяем…' : confirm ? 'Да, отменить' : 'Отменить бронирование'}
          </button>
        )}
        <button
          className="button secondary"
          disabled={busy}
          onClick={confirm ? () => setConfirm(false) : onClose}
        >
          {confirm ? 'Назад' : 'Закрыть'}
        </button>
      </div>
    </Modal>
  );
}
