export const schema = `
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS resources (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      kind TEXT NOT NULL CHECK (kind IN ('room', 'equipment')),
      capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 100),
      location TEXT NOT NULL,
      description TEXT NOT NULL,
      archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1))
    ) STRICT;

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY,
      resourceId INTEGER NOT NULL REFERENCES resources(id),
      title TEXT NOT NULL,
      organizer TEXT NOT NULL,
      -- Лимит 200 = NOTE_MAX (shared/types.ts); те же правила в миграции (connection.ts).
      -- length() считает символы, сервис — единицы UTF-16, поэтому CHECK мягче сервиса.
      note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
      start INTEGER NOT NULL CHECK (start % 900000 = 0),
      end INTEGER NOT NULL CHECK (end % 900000 = 0 AND end > start),
      createdAt INTEGER NOT NULL
    ) STRICT;

    CREATE INDEX IF NOT EXISTS booking_resource_time ON bookings(resourceId, start, end);
    CREATE INDEX IF NOT EXISTS booking_time ON bookings(start, end);

    -- The trigger runs inside the INSERT transaction, including across connections.
    -- Strict inequalities allow one booking to start exactly when another ends.
    CREATE TRIGGER IF NOT EXISTS prevent_overlap BEFORE INSERT ON bookings
    WHEN EXISTS (
      SELECT 1 FROM bookings
      WHERE resourceId = NEW.resourceId AND start < NEW.end AND end > NEW.start
    )
    BEGIN
      SELECT RAISE(ABORT, 'booking_overlap');
    END;
`;
