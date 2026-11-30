---
name: add-api-endpoint
description: Adds a new API endpoint to the "Место" server from a text description — route, controller, service with validation, repository method (or a new repository with a SQLite adapter), new tables/columns with an idempotent migration, shared types and tests. Use when the user asks to add/create a new endpoint, API method, /api/... route, or a new entity exposed via the API (including Russian requests like «добавь эндпоинт», «новая ручка», «API-метод»).
argument-hint: <endpoint description, e.g. "GET /api/resources/:id/bookings — a resource's bookings for a day">
---

# Adding an API endpoint

Goal: from the description in `$ARGUMENTS` (or the user's message), add an endpoint by going through
every layer — **routes → controllers → services → repository contracts → SQLite adapter → schema** —
without breaking the rules in `AGENTS.md`. Code templates for each layer are in
[templates.md](templates.md); read it when you get to writing code.

User-facing strings (API error messages, test names, UI text) stay **in Russian**, as required by
`AGENTS.md`.

## 0. Parse the description and write a spec

Before writing code, formulate the spec (and show it to the user as a short list):

| Item                | What to decide                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Method and path     | `GET/POST/PATCH/PUT/DELETE /api/...`; path parameters (`:id`)                                                      |
| Input               | path parameters, query (`req.query`), JSON body — with types, required/optional, constraints (length, range, enum) |
| Output              | success status (`200` read / `201` create / `204` no body) and JSON shape                                          |
| Errors              | which cases produce `validation` (400), `notFound` (404), `conflict` (409); error messages **in Russian**          |
| Business rules      | invariants, time dependency (`now`), relations to existing entities                                                |
| Storage             | are current tables enough; is a new repository method, new repository, new table or new columns needed             |
| Database guarantees | what must be enforced by a constraint/trigger (uniqueness, overlaps, FKs) rather than a read-then-insert check     |

If the description is missing a decision that changes the API contract (e.g. response format, what
to do on conflict, whether a new column is needed or a computed value is enough), ask the user one
question. Decide the rest by analogy with existing endpoints and list your assumptions explicitly.

Before making changes, read the current versions of the files you will modify (at minimum
`server/routes/api.ts`, `server/container.ts`, `server/services/repositories.ts`, the relevant
service/controller/repository, `server/database/schema.ts`, `shared/types.ts`).

## 1. Shared types — `shared/types.ts`

- New entity → `interface` + input type (`Omit<Entity, 'id' | ...>`), like `Resource`/`ResourceInput`.
- New fields on an existing entity → add them to the interface. Remember the client uses these
  types: run `npm run build` after changing them.
- Constants for rules shared by client and server (limits, steps) also go here.
- No `enum`/`namespace` (`erasableSyntaxOnly`) — use literal unions.

## 2. Database schema — `server/database/`

Skip this step if the current tables are sufficient.

**New table** — add to `schema.ts` a `CREATE TABLE IF NOT EXISTS ... STRICT` with `CHECK`,
`REFERENCES` (FKs are enabled), `UNIQUE`, the needed `CREATE INDEX IF NOT EXISTS`, and, if required,
a trigger modeled on `prevent_overlap` (`RAISE(ABORT, '<error_code>')`).

**New columns in an existing table** — `CREATE TABLE IF NOT EXISTS` does not alter databases that
already exist (`data/mesto.sqlite`), so two changes are needed:

1. Add the column to the `CREATE TABLE` in `schema.ts` (for new databases).
2. Add an idempotent migration in `server/database/migrations.ts` (create the file if missing) and
   call `migrate(db)` in `openDatabase` **between** `db.exec(schema)` and `seedResources(db)`.
   The migration checks `PRAGMA table_info(<table>)` and runs a static
   `ALTER TABLE ... ADD COLUMN ...` inside `BEGIN IMMEDIATE`, so two concurrent connections don't
   fail with `duplicate column name`. The template is in templates.md.

SQLite limitations for `ADD COLUMN`:

- `NOT NULL` requires a non-null `DEFAULT`; `UNIQUE`/`PRIMARY KEY` cannot be added (use
  `CREATE UNIQUE INDEX` in the migration).
- Create indexes and triggers that reference the new column **in the migration after the ALTER**,
  not in `schema.ts`: on an old database `schema` runs before the migration and would fail on the
  missing column.
- Update `seed.ts` if the column is `NOT NULL` without a meaningful default or the seed should fill it.

SQL in every `prepare`/`exec` is **static**: no interpolation or concatenation (ESLint catches this);
external values go only through `?` parameters.

## 3. Repository contract — `server/services/repositories.ts`

- New method on an existing repository → add it to the interface (`ResourceRepository` /
  `BookingRepository`). Keep the signature narrow, in domain types, with no SQL concepts.
- New entity → a new `XxxRepository` interface in the same file.
- Services depend only on these interfaces; if a service needs another entity's repository, accept
  `Pick<OtherRepository, 'findById'>`, as `createBookingService` does.

## 4. SQLite adapter — `server/repositories/sqlite-<entity>-repository.ts`

- Existing adapter → implement the new method. New entity → a new file
  `createSqliteXxxRepository(db: DatabaseSync): XxxRepository`.
- Cast `get`/`all` results with `as unknown as T` / `T | undefined`.
- After an `INSERT`, re-read the row by `result.lastInsertRowid`.
- Translate storage errors (`UNIQUE constraint`, a `RAISE` code, `FOREIGN KEY constraint`) into
  `RepositoryConflictError('<code>', { cause: error })`; rethrow everything else unchanged.
- No business logic and no user-facing messages.
- Multi-step mutations go in a transaction (`BEGIN`/`COMMIT`/`ROLLBACK`, as in `seed.ts`).

## 5. Service — `server/services/<entity>-service.ts`

- Existing service → add a method to the returned object. New entity → a new file with
  `createXxxService(repo: XxxRepository, ...)` and `export type XxxService = ReturnType<typeof createXxxService>`.
- Don't import Express, `node:sqlite` or concrete repositories.
- Accept body and query as `unknown` and narrow them with the `validation.ts` helpers (`object`,
  `text`, `positiveId`); add new reusable checks there. If `positiveId`'s error message doesn't fit
  the new entity, extend the helper with a parameter instead of copying it.
- Query values arrive as strings: parse them as in `bookings.list`
  (`typeof v === 'string' && v.trim() ? Number(v) : NaN`).
- Dependence on the current time → an optional `now = Date.now()` parameter as the last argument.
- Errors → `new AppError('validation' | 'notFound' | 'conflict', '<message in Russian>')`;
  catch `RepositoryConflictError` and translate it into `AppError('conflict', ...)`.
- If a rule is duplicated in a `CHECK` and/or on the client (`BookingForm.tsx`, `ResourceForm.tsx`),
  keep them consistent.

## 6. Container — `server/container.ts`

- New repository → create it in `createServices` via `createSqliteXxxRepository(db)`.
- New service → add a key to the returned object; the `Services` type is inferred automatically.

## 7. Controller — `server/controllers/<entity>-controller.ts`

- Existing controller → a new `RequestHandler`, added to `return { ... }`.
  New entity → `createXxxController(service: XxxService)`.
- Transport only: read `req.params` / `req.query` / `req.body`, call the service, set the status.
- Path id parameter: `RequestHandler<{ id: string }>` and `/^\d+$/.test(id) ? Number(id) : NaN`;
  validation happens in the service.
- Express 5 forwards thrown errors to `errorHandler` itself — no `try/catch` in controllers.

## 8. Route — `server/routes/api.ts`

- Register `router.<method>('/path', controller.handler)` **before** the fallback
  `router.use(... 'API-маршрут не найден.')`.
- Order matters: static paths (`/resources/stats`) above parameterized ones (`/resources/:id`).

## 9. Tests — `server/tests/booking.test.ts`

Tests live in the single test file, with Russian names, as `void test('...', () => { ... })`.
Add:

- **Service + database**: the success path (check the result and the stored state via
  `db.prepare(...)`), every error branch via
  `assert.throws(..., hasCode('validation' | 'notFound' | 'conflict'))`, boundary values. Use a
  fixed `now`.
- **HTTP**: in the existing HTTP test or a new one modeled on it
  (`createApp(services).listen(0, '127.0.0.1')`) — success status, JSON shape, 400/404/409 with an
  `{ error }` body.
- **Migration** (if an existing table's schema changed): create a file database with the old schema
  (without the new column) in a temp directory, then call `openDatabase` on it — the column exists,
  old rows got the default, and a second `openDatabase` doesn't fail.
- **Concurrency** (if there is a database-level guarantee): two independent `openDatabase`
  connections on one file, or parallel HTTP requests, as in the existing tests.

## 10. Client (only if the description requires it)

If the UI needs the endpoint — call it through `api<T>()` from `client/lib/api.ts`, keep state in
`useWorkspaceData`/`App.tsx`, UI text in Russian. Otherwise don't touch the client.

## 11. Documentation and verification

1. Update the Architecture section of `AGENTS.md`: list of service methods, new files, and
   rules/invariants if they changed.
2. `npm run lint:fix && npm run format`
3. `npm run validate` — must pass completely (warnings fail lint too).
4. `npm run build` if `shared/` or `client/` changed.
5. Report to the user: the endpoint spec (method, path, input, output, errors), the list of
   changed/created files, the assumptions made and the verification results. Don't commit unless asked.

## Checklist

- [ ] Spec agreed / assumptions listed
- [ ] `shared/types.ts`
- [ ] `schema.ts` (+ `migrations.ts` and its call in `connection.ts` for new columns; `seed.ts` if needed)
- [ ] interface in `services/repositories.ts`
- [ ] SQLite adapter, static SQL, `RepositoryConflictError`
- [ ] service with validation and Russian `AppError` messages
- [ ] `container.ts`
- [ ] controller
- [ ] route before the fallback
- [ ] tests: service, HTTP, migration/concurrency if applicable
- [ ] `AGENTS.md`
- [ ] `npm run validate` (+ `npm run build`)
