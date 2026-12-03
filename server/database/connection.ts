import { DatabaseSync } from 'node:sqlite';
import { schema } from './schema.ts';
import { seedResources } from './seed.ts';

// Adds columns missing from databases created by older versions; safe to run repeatedly.
function migrate(db: DatabaseSync) {
  const columns = db.prepare('PRAGMA table_info(resources)').all() as unknown as { name: string }[];
  if (!columns.some((column) => column.name === 'archived')) {
    db.exec(
      'ALTER TABLE resources ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))',
    );
  }
  const bookingColumns = db.prepare('PRAGMA table_info(bookings)').all() as unknown as {
    name: string;
  }[];
  if (!bookingColumns.some((column) => column.name === 'note')) {
    db.exec(
      "ALTER TABLE bookings ADD COLUMN note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200)",
    );
  }
}

export function openDatabase(path: string) {
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(schema);
  migrate(db);
  seedResources(db);
  return db;
}
