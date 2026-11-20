import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Resource, ResourceKind } from '../../../shared/types.ts';
import { api, errorMessage } from '../../lib/api.ts';
import { Modal } from '../../components/ui/Modal.tsx';

export function ResourceForm({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (resource: Resource) => void;
}) {
  const [kind, setKind] = useState<ResourceKind>('room');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onSaved(
        await api<Resource>('/resources', {
          method: 'POST',
          body: JSON.stringify({
            name: data.get('name'),
            kind,
            capacity: Number(data.get('capacity')),
            location: data.get('location'),
            description: data.get('description'),
          }),
        }),
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Добавить ресурс"
      subtitle="Новое место для встреч или полезное оборудование."
      onClose={onClose}
      busy={busy}
    >
      <form className="form" onSubmit={(event) => void handleSubmit(event)}>
        <fieldset disabled={busy}>
          <label>
            Тип
            <select value={kind} onChange={(event) => setKind(event.target.value as ResourceKind)}>
              <option value="room">Переговорная</option>
              <option value="equipment">Оборудование</option>
            </select>
          </label>
          <label>
            Название
            <input name="name" placeholder="Например, Северная" maxLength={60} required autoFocus />
          </label>
          <div className="form-row">
            <label>
              Расположение
              <input name="location" maxLength={80} placeholder="Этаж или зона" required />
            </label>
            <label>
              {kind === 'room' ? 'Количество мест' : 'Количество единиц'}
              <input
                key={kind}
                name="capacity"
                type="number"
                min={1}
                max={kind === 'room' ? 100 : 1}
                defaultValue={kind === 'room' ? 4 : 1}
                readOnly={kind === 'equipment'}
                required
              />
            </label>
          </div>
          <label>
            Описание <span className="optional">необязательно</span>
            <textarea
              name="description"
              rows={3}
              maxLength={300}
              placeholder="Что полезно знать об этом ресурсе?"
            />
          </label>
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
          <button className="button primary" disabled={busy}>
            {busy ? 'Добавляем…' : 'Добавить ресурс'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
