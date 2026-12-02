import type { Resource } from '../../../shared/types.ts';
import { Icon } from '../../components/ui/Icon.tsx';

export function ResourceCard({
  resource,
  index,
  onBook,
  onToggleArchive,
}: {
  resource: Resource;
  index: number;
  onBook: (resourceId: number) => void;
  onToggleArchive: (resource: Resource) => void;
}) {
  return (
    <article className={`resource-card${resource.archived ? ' archived' : ''}`}>
      <div className={`resource-cover tone-${index % 4}`}>
        <span className="cover-circle" />
        <span className="cover-line" />
        <Icon name={resource.kind === 'room' ? 'room' : 'equipment'} size={42} />
        <span className="kind-badge">
          {resource.kind === 'room' ? 'Переговорная' : 'Оборудование'}
        </span>
        {resource.archived && <span className="archived-badge">В архиве</span>}
      </div>
      <div className="resource-card-body">
        <h3>{resource.name}</h3>
        <p className="resource-location">
          <Icon name="pin" size={14} />
          {resource.location}
        </p>
        <p className="resource-description">
          {resource.description || 'Всё готово к вашим планам.'}
        </p>
        <div className="resource-card-footer">
          <span>
            <Icon name={resource.kind === 'room' ? 'users' : 'equipment'} size={16} />
            {resource.kind === 'room' ? `Мест: ${resource.capacity}` : '1 единица'}
          </span>
          <button className="text-button" onClick={() => onToggleArchive(resource)}>
            {resource.archived ? 'Вернуть из архива' : 'В архив'}
          </button>
          {!resource.archived && (
            <button className="text-button" onClick={() => onBook(resource.id)}>
              Забронировать
              <Icon name="arrow" size={14} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
