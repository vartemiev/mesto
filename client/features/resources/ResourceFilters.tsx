import type { ResourceFilter } from '../../app/types.ts';
import { Icon } from '../../components/ui/Icon.tsx';

const filters: [ResourceFilter, string][] = [
  ['all', 'Все ресурсы'],
  ['room', 'Переговорные'],
  ['equipment', 'Оборудование'],
];

export function ResourceFilters({
  filter,
  query,
  showArchived,
  onShowArchivedChange,
  onFilterChange,
  onQueryChange,
}: {
  filter: ResourceFilter;
  query: string;
  showArchived?: boolean;
  onShowArchivedChange: (value: boolean) => void;
  onFilterChange: (filter: ResourceFilter) => void;
  onQueryChange: (query: string) => void;
}) {
  return (
    <div className="panel-toolbar">
      <div className="filter-tabs" role="group" aria-label="Тип ресурса">
        {filters.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            className={filter === value ? 'selected' : ''}
            onClick={() => onFilterChange(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {showArchived !== undefined && (
        <label className="archive-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => onShowArchivedChange(event.target.checked)}
          />
          Показывать архивные
        </label>
      )}
      <label className="search-box">
        <Icon name="search" size={17} />
        <input
          aria-label="Найти ресурс"
          placeholder="Найти ресурс…"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
        />
        {query && (
          <button
            className="clear-search"
            onClick={() => onQueryChange('')}
            aria-label="Очистить поиск"
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </label>
    </div>
  );
}
