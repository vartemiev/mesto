import { AppError, RepositoryConflictError } from '../errors.ts';
import type { ResourceRepository } from './repositories.ts';
import { positiveId, object, text } from './validation.ts';

export function createResourceService(resources: ResourceRepository) {
  return {
    list(query: { archived?: unknown } = {}) {
      const { archived } = query;
      if (
        archived !== undefined &&
        archived !== 'true' &&
        archived !== 'false' &&
        archived !== 'all'
      ) {
        throw new AppError('validation', 'Недопустимое значение фильтра архива.');
      }
      return resources.list(archived ?? 'false');
    },
    setArchived(id: unknown, input: unknown) {
      const resourceId = positiveId(id);
      const { archived } = object(input);
      if (typeof archived !== 'boolean') {
        throw new AppError('validation', 'Поле archived должно быть true или false.');
      }
      const updated = resources.setArchived(resourceId, archived);
      if (!updated) throw new AppError('notFound', 'Ресурс не найден.');
      return updated;
    },
    create(input: unknown) {
      const data = object(input);
      const name = text(data.name, 'Название', 60);
      const location = text(data.location, 'Расположение', 80);
      const description = text(data.description, 'Описание', 300, true);
      if (data.kind !== 'room' && data.kind !== 'equipment') {
        throw new AppError('validation', 'Выберите переговорную или оборудование.');
      }
      if (
        typeof data.capacity !== 'number' ||
        !Number.isInteger(data.capacity) ||
        data.capacity < 1 ||
        data.capacity > 100
      ) {
        throw new AppError('validation', 'Вместимость должна быть целым числом от 1 до 100.');
      }
      if (data.kind === 'equipment' && data.capacity !== 1) {
        throw new AppError(
          'validation',
          'Добавляйте каждую единицу оборудования отдельным ресурсом.',
        );
      }
      try {
        return resources.create({
          name,
          kind: data.kind,
          capacity: data.capacity,
          location,
          description,
        });
      } catch (error) {
        if (error instanceof RepositoryConflictError) {
          throw new AppError('conflict', 'Ресурс с таким названием уже существует.');
        }
        throw error;
      }
    },
  };
}

export type ResourceService = ReturnType<typeof createResourceService>;
