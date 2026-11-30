# Code templates for add-api-endpoint

The examples use a hypothetical new entity, a "resource note" (`Note`), and a new column
`resources.floor`. Substitute your own names; keep the style, `.ts` extensions in imports and
`import type`.

User-facing strings (error messages, test names, test data) stay in Russian, as `CLAUDE.md` requires.

## shared/types.ts

```ts
export interface Note {
  id: number;
  resourceId: number;
  text: string;
  createdAt: number;
}

export type NoteInput = Omit<Note, 'id' | 'createdAt'>;
```

## server/database/schema.ts — new table

```sql
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY,
      resourceId INTEGER NOT NULL REFERENCES resources(id),
      text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 300),
      createdAt INTEGER NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS note_resource ON notes(resourceId, createdAt);
```

## server/database/migrations.ts — new column in an existing table

```ts
import type { DatabaseSync } from 'node:sqlite';

function hasColumn(db: DatabaseSync, table: 'resources' | 'bookings', column: string) {
  // PRAGMA doesn't accept bound parameters, so the table comes only from a fixed set of literals.
  const rows =
    table === 'resources'
      ? db.prepare('PRAGMA table_info(resources)').all()
      : db.prepare('PRAGMA table_info(bookings)').all();
  return rows.some((row) => row.name === column);
}

// Idempotent: safe for new databases (the column already exists from schema.ts), old databases
// and several connections opening the same file at once.
export function migrate(db: DatabaseSync) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!hasColumn(db, 'resources', 'floor')) {
      db.exec(
        'ALTER TABLE resources ADD COLUMN floor INTEGER NOT NULL DEFAULT 1 CHECK (floor BETWEEN 0 AND 50)',
      );
    }
    // Indexes/triggers on the new column go here, after the ALTER, not in schema.ts.
    db.exec('CREATE INDEX IF NOT EXISTS resource_floor ON resources(floor)');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
```

In `schema.ts`, add the same column to `CREATE TABLE resources`:
`floor INTEGER NOT NULL DEFAULT 1 CHECK (floor BETWEEN 0 AND 50),`.

`server/database/connection.ts`:

```ts
import { migrate } from './migrations.ts';

export function openDatabase(path: string) {
  const db = new DatabaseSync(path, { timeout: 5000 });
  db.exec(schema);
  migrate(db);
  seedResources(db);
  return db;
}
```

## server/services/repositories.ts

```ts
export interface NoteRepository {
  listByResource(resourceId: number): Note[];
  create(input: Omit<Note, 'id'>): Note;
}
```

## server/repositories/sqlite-note-repository.ts

```ts
import type { DatabaseSync } from 'node:sqlite';
import type { Note } from '../../shared/types.ts';
import { RepositoryConflictError } from '../errors.ts';
import type { NoteRepository } from '../services/repositories.ts';

export function createSqliteNoteRepository(db: DatabaseSync): NoteRepository {
  return {
    listByResource(resourceId) {
      return db
        .prepare('SELECT * FROM notes WHERE resourceId = ? ORDER BY createdAt, id')
        .all(resourceId) as unknown as Note[];
    },
    create({ resourceId, text, createdAt }) {
      try {
        const result = db
          .prepare('INSERT INTO notes (resourceId, text, createdAt) VALUES (?, ?, ?)')
          .run(resourceId, text, createdAt);
        return db
          .prepare('SELECT * FROM notes WHERE id = ?')
          .get(result.lastInsertRowid) as unknown as Note;
      } catch (error) {
        if (error instanceof Error && error.message.includes('UNIQUE constraint')) {
          throw new RepositoryConflictError('note_exists', { cause: error });
        }
        throw error;
      }
    },
  };
}
```

## server/services/note-service.ts

```ts
import { AppError, RepositoryConflictError } from '../errors.ts';
import type { NoteRepository, ResourceRepository } from './repositories.ts';
import { object, positiveId, text } from './validation.ts';

export function createNoteService(
  notes: NoteRepository,
  resources: Pick<ResourceRepository, 'findById'>,
) {
  return {
    listByResource(resourceId: unknown) {
      const id = positiveId(resourceId);
      if (!resources.findById(id)) throw new AppError('notFound', 'Ресурс не найден.');
      return notes.listByResource(id);
    },
    create(resourceId: unknown, input: unknown, now = Date.now()) {
      const id = positiveId(resourceId);
      const data = object(input);
      const value = text(data.text, 'Текст заметки', 300);
      if (!resources.findById(id)) throw new AppError('notFound', 'Ресурс не найден.');
      try {
        return notes.create({ resourceId: id, text: value, createdAt: now });
      } catch (error) {
        if (error instanceof RepositoryConflictError) {
          throw new AppError('conflict', 'Такая заметка уже существует.');
        }
        throw error;
      }
    },
  };
}

export type NoteService = ReturnType<typeof createNoteService>;
```

## server/container.ts

```ts
const notes = createSqliteNoteRepository(db);
return {
  resources: createResourceService(resources),
  bookings: createBookingService(bookings, resources),
  notes: createNoteService(notes, resources),
};
```

## server/controllers/note-controller.ts

```ts
import type { RequestHandler } from 'express';
import type { NoteService } from '../services/note-service.ts';

const toId = (value: string) => (/^\d+$/.test(value) ? Number(value) : NaN);

export function createNoteController(service: NoteService) {
  const list: RequestHandler<{ id: string }> = (req, res) => {
    res.json(service.listByResource(toId(req.params.id)));
  };
  const create: RequestHandler<{ id: string }> = (req, res) => {
    res.status(201).json(service.create(toId(req.params.id), req.body));
  };
  return { list, create };
}
```

## server/routes/api.ts

```ts
const notes = createNoteController(services.notes);
// ...existing routes...
router.get('/resources/:id/notes', notes.list);
router.post('/resources/:id/notes', notes.create);
router.use((_req, _res, next) => next(new AppError('notFound', 'API-маршрут не найден.')));
```

## server/tests/booking.test.ts

```ts
void test('заметки: создание, валидация и несуществующий ресурс', () => {
  const note = services.notes.create(1, { text: ' Сломан маркер ' }, now);
  assert.equal(note.text, 'Сломан маркер');
  assert.deepEqual(services.notes.listByResource(1), [note]);
  assert.throws(() => services.notes.create(1, { text: ' ' }, now), hasCode('validation'));
  assert.throws(() => services.notes.create(999, { text: 'x' }, now), hasCode('notFound'));
  assert.throws(() => services.notes.create(1, null, now), hasCode('validation'));
});

void test('миграция добавляет колонку floor в существующую БД', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  const path = join(dir, 'old.sqlite');
  try {
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE resources (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      kind TEXT NOT NULL, capacity INTEGER NOT NULL, location TEXT NOT NULL, description TEXT NOT NULL
    ) STRICT`);
    old.exec(`INSERT INTO resources (name, kind, capacity, location, description)
      VALUES ('Старая', 'room', 4, '1 этаж', '')`);
    old.close();
    openDatabase(path).close();
    const db = openDatabase(path); // reopening doesn't fail
    try {
      assert.equal(db.prepare('SELECT floor FROM resources WHERE id = 1').get()?.floor, 1);
    } finally {
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
```

The migration test needs a value import `import { DatabaseSync } from 'node:sqlite';`
(the file currently has only `import type`).

HTTP checks, modeled on the existing `HTTP API: ...` test:

```ts
const created = await fetch(`${url}/resources/1/notes`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: 'Сломан маркер' }),
});
assert.equal(created.status, 201);
assert.equal((await fetch(`${url}/resources/abc/notes`)).status, 400);
assert.equal((await fetch(`${url}/resources/999/notes`)).status, 404);
```
