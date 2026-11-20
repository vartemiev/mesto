import { DatabaseSync } from 'node:sqlite';
import { schema } from './schema.ts';
import { seedResources } from './seed.ts';

export function openDatabase(path: string) {
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(schema);
  seedResources(db);
  return db;
}
