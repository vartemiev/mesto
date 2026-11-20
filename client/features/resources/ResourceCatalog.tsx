import type { Resource } from '../../../shared/types.ts';
import { ResourceCard } from './ResourceCard.tsx';

export function ResourceCatalog({
  resources,
  onBook,
}: {
  resources: Resource[];
  onBook: (resourceId: number) => void;
}) {
  return (
    <div className="resource-grid">
      {resources.map((resource, index) => (
        <ResourceCard key={resource.id} resource={resource} index={index} onBook={onBook} />
      ))}
    </div>
  );
}
