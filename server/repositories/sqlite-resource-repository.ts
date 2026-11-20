import type { DatabaseSync } from 'node:sqlite';
import type { Resource } from '../../shared/types.ts';
import { RepositoryConflictError } from '../errors.ts';
import type { ResourceRepository } from '../services/repositories.ts';

export function createSqliteResourceRepository(db: DatabaseSync): ResourceRepository {
  return {
    list() {
      return db.prepare('SELECT * FROM resources ORDER BY id').all() as unknown as Resource[];
    },
    findById(id) {
      return db.prepare('SELECT * FROM resources WHERE id = ?').get(id) as unknown as
        Resource | undefined;
    },
    create({ name, kind, capacity, location, description }) {
      try {
        const result = db
          .prepare(
            `
          INSERT INTO resources (name, kind, capacity, location, description) VALUES (?, ?, ?, ?, ?)
        `,
          )
          .run(name, kind, capacity, location, description);
        return db
          .prepare('SELECT * FROM resources WHERE id = ?')
          .get(result.lastInsertRowid) as unknown as Resource;
      } catch (error) {
        if (error instanceof Error && error.message.includes('UNIQUE constraint')) {
          throw new RepositoryConflictError('resource_name_exists', { cause: error });
        }
        throw error;
      }
    },
  };
}
