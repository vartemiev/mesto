import type { DatabaseSync } from 'node:sqlite';
import type { Resource } from '../../shared/types.ts';
import { RepositoryConflictError } from '../errors.ts';
import type { ResourceRepository } from '../services/repositories.ts';

type ResourceRow = Omit<Resource, 'archived'> & { archived: number };

function toResource(row: ResourceRow): Resource {
  return { ...row, archived: row.archived === 1 };
}

export function createSqliteResourceRepository(db: DatabaseSync): ResourceRepository {
  function findById(id: number) {
    // prettier-ignore
    const row = db
      .prepare('SELECT * FROM resources WHERE id = ?')
      .get(id) as unknown as ResourceRow | undefined;

    return row && toResource(row);
  }

  return {
    list(archived) {
      const rows = db
        .prepare(`SELECT * FROM resources WHERE (? = 'all' OR archived = (? = 'true')) ORDER BY id`)
        .all(archived, archived) as unknown as ResourceRow[];

      return rows.map(toResource);
    },

    findById,

    create({ name, kind, capacity, location, description }) {
      try {
        const result = db
          .prepare(
            `INSERT INTO resources (name, kind, capacity, location, description) VALUES (?, ?, ?, ?, ?)`,
          )
          .run(name, kind, capacity, location, description);

        return findById(Number(result.lastInsertRowid)) as Resource;
      } catch (error) {
        if (error instanceof Error && error.message.includes('UNIQUE constraint')) {
          throw new RepositoryConflictError('resource_name_exists', { cause: error });
        }

        throw error;
      }
    },

    setArchived(id, archived) {
      // prettier-ignore
      db
        .prepare(`UPDATE resources SET archived = ? WHERE id = ?`)
        .run(archived ? 1 : 0, id);

      return findById(id);
    },
  };
}
