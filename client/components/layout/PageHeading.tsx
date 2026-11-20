import { Icon } from '../ui/Icon.tsx';
import type { View } from '../../app/types.ts';

export function PageHeading({
  view,
  disabled,
  onAction,
}: {
  view: View;
  disabled: boolean;
  onAction: () => void;
}) {
  return (
    <section className="page-heading">
      <div>
        <p className="eyebrow">ПЛАНИРУЙТЕ ВМЕСТЕ</p>
        <h1>{view === 'schedule' ? 'Место для ваших планов' : 'Всё для хорошей встречи'}</h1>
        <p>
          {view === 'schedule'
            ? 'Переговорные и оборудование — в одном расписании.'
            : 'Выберите пространство или добавьте новый ресурс команды.'}
        </p>
      </div>
      <button
        className="button primary"
        onClick={onAction}
        disabled={disabled}
      >
        <Icon name="plus" size={18} />
        {view === 'schedule' ? 'Забронировать' : 'Добавить ресурс'}
      </button>
    </section>
  );
}
