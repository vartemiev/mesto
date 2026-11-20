import { Icon } from '../ui/Icon.tsx';
import type { View } from '../../app/types.ts';

export function Sidebar({
  view,
  resourceCount,
  onViewChange,
}: {
  view: View;
  resourceCount: number;
  onViewChange: (view: View) => void;
}) {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <aside className="sidebar">
      <a href="/" className="brand" aria-label="Место — на главную">
        <span className="brand-mark">
          <i />
          <i />
          <i />
          <i />
        </span>
        <span>
          место<span className="brand-dot">.</span>
          <small>пространство команды</small>
        </span>
      </a>
      <div className="workspace">
        <span className="workspace-avatar">М</span>
        <div>
          <strong>Наш офис</strong>
          <small>Общее пространство</small>
        </div>
        <span className="online-dot" />
      </div>
      <p className="nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</p>
      <nav aria-label="Основная навигация">
        <button
          className={view === 'schedule' ? 'nav-item active' : 'nav-item'}
          onClick={() => onViewChange('schedule')}
          aria-current={view === 'schedule' ? 'page' : undefined}
        >
          <Icon name="calendar" />
          Расписание
          <span className="nav-dot" />
        </button>
        <button
          className={view === 'resources' ? 'nav-item active' : 'nav-item'}
          onClick={() => onViewChange('resources')}
          aria-current={view === 'resources' ? 'page' : undefined}
        >
          <Icon name="layers" />
          Ресурсы<span className="nav-count">{resourceCount}</span>
        </button>
      </nav>
      <div className="sidebar-bottom">
        <div className="quiet-note">
          <Icon name="leaf" size={25} />
          <strong>Больше места для идей</strong>
          <p>
            Найдите пространство.
            <br />
            Остальное — за вашей командой.
          </p>
        </div>
        <div className="timezone">
          <Icon name="globe" size={15} />
          <span>{timezone}</span>
        </div>
        <div className="profile">
          <span className="profile-avatar">
            <Icon name="users" size={19} />
          </span>
          <div>
            <strong>Общий доступ</strong>
            <small>Для всей команды</small>
          </div>
        </div>
      </div>
    </aside>
  );
}
