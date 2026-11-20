import { AppError, RepositoryConflictError } from '../errors.ts';
import type { ResourceRepository } from './repositories.ts';
import { object, text } from './validation.ts';

export function createResourceService(resources: ResourceRepository) {
  return {
    list() {
      return resources.list();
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
