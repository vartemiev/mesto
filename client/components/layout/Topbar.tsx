import { Icon } from '../ui/Icon.tsx';
import type { View } from '../../app/types.ts';

export function Topbar({
  view,
}: {
  view: View;
}) {
  return (
    <header className="topbar">
      <div className="breadcrumbs">
        Наш офис
        <Icon name="arrow" size={13} />
        <strong>{view === 'schedule' ? 'Расписание' : 'Ресурсы'}</strong>
      </div>
      <span className="topbar-label">
        <span className="online-dot" />
        Пространство для совместной работы
      </span>
    </header>
  );
}
