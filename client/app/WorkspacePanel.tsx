import type { Booking, Resource } from '../../shared/types.ts';
import type { ResourceFilter, View } from './types.ts';
import { Icon } from '../components/ui/Icon.tsx';
import { ResourceFilters } from '../features/resources/ResourceFilters.tsx';
import { ResourceCatalog } from '../features/resources/ResourceCatalog.tsx';
import { DateControls } from '../features/schedule/DateControls.tsx';
import { Timeline } from '../features/schedule/Timeline.tsx';

export function WorkspacePanel({
  view,
  day,
  filter,
  query,
  showArchived,
  visibleResources,
  visibleBookings,
  loading,
  error,
  now,
  onDayChange,
  onFilterChange,
  onQueryChange,
  onShowArchivedChange,
  onToggleArchive,
  onRefresh,
  onCreate,
  onSelect,
}: {
  view: View;
  day: string;
  filter: ResourceFilter;
  query: string;
  showArchived: boolean;
  visibleResources: Resource[];
  visibleBookings: Booking[];
  loading: boolean;
  error: string;
  now: number;
  onDayChange: (day: string) => void;
  onFilterChange: (filter: ResourceFilter) => void;
  onQueryChange: (query: string) => void;
  onShowArchivedChange: (value: boolean) => void;
  onToggleArchive: (resource: Resource) => void;
  onRefresh: () => void;
  onCreate: (resourceId?: number, start?: number) => void;
  onSelect: (booking: Booking) => void;
}) {
  return (
    <section
      className="schedule-panel"
      aria-label={view === 'schedule' ? 'Расписание' : 'Каталог ресурсов'}
    >
      <div className="panel-heading">
        <div className="section-title">
          <h2>{view === 'schedule' ? 'Расписание' : 'Ресурсы офиса'}</h2>
          <span className="count-pill">{visibleResources.length}</span>
        </div>
        <div className="date-controls">
          {view === 'schedule' && <DateControls day={day} onDayChange={onDayChange} />}
          <button
            className="icon-button refresh-button"
            aria-label="Обновить расписание"
            disabled={loading}
            onClick={onRefresh}
          >
            <Icon name="refresh" size={17} />
          </button>
        </div>
      </div>
      <ResourceFilters
        filter={filter}
        query={query}
        showArchived={view === 'resources' ? showArchived : undefined}
        onShowArchivedChange={onShowArchivedChange}
        onFilterChange={onFilterChange}
        onQueryChange={onQueryChange}
      />

      {loading ? (
        <div className="loading-state" role="status">
          <span className="spinner" />
          Загружаем пространство…
        </div>
      ) : error ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="refresh" size={26} />
          </span>
          <h3>Не удалось загрузить данные</h3>
          <p role="alert">{error}</p>
          <button className="button secondary" onClick={onRefresh}>
            Попробовать снова
          </button>
        </div>
      ) : !visibleResources.length ? (
        <div className="empty-state">
          <span className="empty-icon">
            <Icon name="search" size={26} />
          </span>
          <h3>Ресурсы не найдены</h3>
          <p>Попробуйте другое название или уберите фильтры.</p>
          <button
            className="button secondary"
            onClick={() => {
              onFilterChange('all');
              onQueryChange('');
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      ) : view === 'schedule' ? (
        <>
          <Timeline
            day={day}
            resources={visibleResources}
            bookings={visibleBookings}
            now={now}
            onCreate={onCreate}
            onSelect={onSelect}
          />
          <div className="calendar-footer">
            <span>
              <i className="legend-dot" />
              Бронирование
            </span>
            <span>
              <i className="legend-now" />
              Текущее время
            </span>
            <p>
              Нажмите на свободное время, чтобы забронировать
              <Icon name="arrow" size={13} />
            </p>
          </div>
        </>
      ) : (
        <ResourceCatalog
          resources={visibleResources}
          onBook={onCreate}
          onToggleArchive={onToggleArchive}
        />
      )}
    </section>
  );
}
