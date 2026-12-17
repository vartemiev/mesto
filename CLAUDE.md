# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

"Место" — a small room/equipment booking service: React 19 + TypeScript client, Express 5 API, SQLite via the built-in `node:sqlite` (`DatabaseSync`). One process, one port (default `3000`, bound to `127.0.0.1`). All UI text, API error messages and test names are in Russian; keep new user-facing strings in Russian.

## Commands

Requires Node.js 24+ (TypeScript is run directly by Node's type stripping — there is no compile step for the server).

```sh
npm run dev      # Express + Vite in middleware mode; client hot-reloads, restart after editing server/
npm run check    # tsc --noEmit
npm run lint     # ESLint; warnings fail the check
npm run lint:fix # ESLint autofixes
npm run format   # Prettier writes formatting
npm run format:check # Prettier checks without changing files
npm run validate # types + lint + formatting + tests
npm test         # test:files guard, then both runners: test:node, test:dom
npm run test:files # fails on a *.test.* file no runner picks up
npm run test:node # node --test over server/tests/*.test.ts and client/tests/*.test.ts
npm run test:dom  # vitest run — jsdom component/hook tests (client/**/*.test.tsx)
npm run build    # check + vite build → dist/
npm start        # serve dist/ (node server/index.ts --production)

# single test by name (regex against the test title)
node --test --test-name-pattern="HTTP API" server/tests/booking.test.ts
npx vitest run -t "серия"
```

Env: `PORT` (default 3000), `MESTO_DB` (default `data/mesto.sqlite`, relative to repo root or absolute). `data/` and `dist/` are gitignored.

## Code quality and formatting

- Project uses ESLint 10 with a flat `eslint.config.mjs` configuration.
- All TypeScript uses `typescript-eslint`'s `recommendedTypeChecked` rules and requires type-only imports. Keep external JSON and Express errors typed as `unknown` until narrowed; handle or explicitly discard promises.
- Client files use `@eslint-react/eslint-plugin`'s `recommended-type-checked` preset, the official React Hooks recommended preset and Vite Fast Refresh rules. Browser globals are scoped to `client/`.
- Server files and Node tooling use `eslint-plugin-n`'s `flat/recommended-module` preset targeting Node.js 24+. Only the built-in experimental `sqlite` API is exempted from the experimental API check. Development imports are allowed in tests, configs and the entry point that mounts Vite; `process.exit` is allowed only in that entry point for shutdown.
- Server lint rules reject interpolation and concatenation directly in `prepare`/`exec` calls. Keep SQL static and bind external values through `?` parameters. This is a targeted guard, not SQL syntax validation or a complete SQL injection analysis; SQLite integration tests remain required for database behavior.
- `.prettierrc.json` sets 2-space indentation, single quotes, semicolons, trailing commas, 100-column wrapping and LF newlines. `.editorconfig` mirrors editor defaults. `eslint-config-prettier` stays last to prevent formatting rule conflicts.
- Generated output, the database, dependencies and IDE metadata are excluded from formatting/linting. Prettier also skips the generated lockfile and environment files.
- Run `npm run validate` before delivering changes and `npm run build` when changing client code. Use `npm run lint:fix` and `npm run format` to apply automatic fixes. Do not disable recommended rules globally to silence individual findings.

## TypeScript constraints

Because Node executes `.ts` files without transpiling, `tsconfig.json` sets `erasableSyntaxOnly` and `verbatimModuleSyntax`:

- No `enum`, `namespace`, or constructor parameter properties (see how `AppError` declares `code` as a field).
- Relative imports must include the `.ts`/`.tsx` extension.
- Type-only imports must use `import type`.

## Architecture

### Server

The dependency flow is **routes → controllers → services → repository contracts**.
SQLite implementations are injected in `server/container.ts`; services never import Express, SQLite, or concrete repositories.

- `server/index.ts` — process entry point: opens the database, composes dependencies, mounts Vite (dev) or `dist/` with an `index.html` SPA fallback (production), starts the listener and handles shutdown.
- `server/app.ts` — `createApp(services)` configures Express, JSON parsing (16 kB body limit), API routes and error middleware. It does not open a database or contain business logic.
- `server/container.ts` — `createServices(db)` wires SQLite repositories to resource/booking services. Tests use the same composition as production (`openDatabase` + `createServices`). Service factories also accept any repository implementation, though no test does this yet.
- `server/routes/api.ts` — declares API endpoints and the unknown API route fallback.
- `server/controllers/` — resource and booking HTTP adapters (`path-id.ts` parses `/:id`): read request parameters/body, call a service and set the response status/body. No SQL or business rules here.
- `server/services/` — resource/booking validation and use cases. `createBookingService` provides `list`, `create`, `createSeries`, `updateNote`, `cancel`; `createResourceService` provides `list`, `create`. Mutation bodies are `unknown`; booking `create`/`updateNote`/`cancel` accept an optional `now` for deterministic tests. Common input helpers live in `validation.ts`.
- `server/services/repositories.ts` — narrow `ResourceRepository`/`BookingRepository` interfaces consumed by services. Implement these contracts to add another storage adapter.
- `server/repositories/` — SQLite adapters: all resource/booking queries and mutations. Storage conflicts become `RepositoryConflictError`; services translate them to user-facing `AppError`s.
- `server/database/connection.ts` — `openDatabase(path)` initializes SQLite; `schema.ts` contains idempotent STRICT tables, indexes, WAL, FKs and the overlap trigger; `seed.ts` inserts four initial resources when empty. Tests use `':memory:'`.
- `server/errors.ts` — transport-independent application errors (`validation`, `notFound`, `conflict`) and storage conflict errors. `server/middleware/error-handler.ts` maps application errors to HTTP 400/404/409, malformed or oversized JSON to its parser status (400/413), anything else to a logged 500, always in the `{ "error": "..." }` API format.
- `server/tests/booking-service.test.ts` — characterization tests of the booking service against SQLite; `server/tests/booking-note.test.ts` — note editing (service + HTTP `PATCH /api/bookings/:id`).

### Tests

Two runners, split by file extension, so neither picks up the other's files:

- **`node:test`** runs `*.test.ts` in `server/tests/` and `client/tests/`. Use it for anything without a DOM — server integration tests and pure client logic such as `client/tests/date.test.ts`, which pins the timezone through `process.env.TZ` (Node re-reads it) to cover 23- and 25-hour DST days.
- **Vitest + jsdom** (`vitest.config.ts`) runs `client/**/*.test.tsx` — components and hooks via `@testing-library/react`. `client/tests/setup.ts` unmounts after each test, loads `jest-dom` matchers and polyfills `<dialog>` methods that jsdom still lacks. `client/tests/stub-fetch.ts` replaces global `fetch` and records calls; `unstubGlobals` restores it.

A new DOM test must be `.test.tsx`, and a new non-DOM test `.test.ts` under `server/tests/` or `client/tests/`. `scripts/check-test-files.mjs` enforces that: a test file no runner picks up fails `npm test` instead of passing silently. Update the script's patterns together with either runner's globs.

`BookingForm.test.tsx` guards the client-side rules that duplicate service validation — extend it whenever those rules change.

### Client

The client is a single-page app without a router. Each React component has its own file; related feature components share a directory.

- `client/main.tsx` — React entry point and global stylesheet import.
- `client/app/App.tsx` — composes the application and owns screen/date/filter/modal state and save/cancel workflows.
- `client/app/WorkspacePanel.tsx` — composes date navigation, filters, loading/error/empty states and the schedule/catalog views.
- `client/app/useWorkspaceData.ts` — fetches resources and bookings for the selected local day, cancels obsolete requests and refreshes after mutations or when the document becomes visible.
- `client/app/types.ts` and `styles.css` — app view/filter types and global styles.
- `client/components/layout/` — sidebar, top bar, page heading and footer.
- `client/components/ui/` — reusable `Icon`, `Modal`, `Toast` primitives.
- `client/features/bookings/` — `BookingForm`, `BookingDetails`, daily `BookingList` and `BookingRow`.
- `client/features/resources/` — `ResourceForm`, `ResourceFilters`, `ResourceCatalog`, `ResourceCard`.
- `client/features/schedule/` — `Timeline`, `DateControls`, `ScheduleStats`.
- `client/hooks/` — clock updates (`useNow`) and transient notification state (`useToast`).
- `client/lib/api.ts` — fetch wrapper and error extraction; surfaces the server's error message.
- `client/lib/date.ts` — local day bounds, formatting and slot helpers. Local midnight boundaries preserve 23/25-hour DST days.
- `shared/types.ts` — `Resource`/`Booking`, input types, `SLOT` (15 min), `MAX_DURATION` (12 h) and the field limits `TITLE_MAX`/`ORGANIZER_MAX`/`NOTE_MAX`, shared by client and server.
- `shared/note.ts` — `normalizeNote`: line-ending and control-character cleanup plus `trim`, used by `server/services/validation.ts` before the length check and by `BookingForm` for its remaining-characters counter, so both measure the same string.

### Booking invariants

- Times are Unix milliseconds everywhere; the client renders in the browser's timezone.
- Start/end must be multiples of `SLOT`; duration 15 min–12 h; start in the future; finished bookings cannot be cancelled or have their note edited (the latter is a conditional `UPDATE ... AND end > ?`, not a read-then-write); equipment always has `capacity: 1`.
- **Overlap prevention lives in the SQLite trigger `prevent_overlap`** in `server/database/schema.ts`. It raises `booking_overlap` inside INSERT; the SQLite adapter translates it to a repository conflict, the booking service produces an application conflict, and HTTP middleware returns 409. Keep this database guarantee: a read-then-insert check cannot protect concurrent requests and separate connections. Intervals are half-open (`[10:00, 11:00)` and `[11:00, 12:00)` may coexist).
- Keep service validation, applicable SQL `CHECK` constraints and `client/features/bookings/BookingForm.tsx` validation consistent when changing rules. SQL currently checks resource kind/capacity, slot alignment and positive interval; service validation additionally checks duration, future start and cancellation rules. The form repeats the service's checks in the same order and with the same messages, built from the shared limits; `required` alone is not enough, since it accepts a whitespace-only value the service rejects.
- `GET /api/bookings` requires `from`/`to` (ms, span ≤ 32 days) and returns bookings that _intersect_ the interval, with an optional `resourceId` filter.
- `note` (optional, ≤ `NOTE_MAX` = 200 chars, set at creation and copied to every booking of a series; `PATCH /api/bookings/:id` with exactly `{ "note": ... }` changes it for one booking that has not finished yet — other fields, a missing or non-string `note` are a 400, `""` clears it): at creation the service coerces non-strings to text (`null` → `"null"`, objects/arrays → JSON), normalizes line breaks to `\n`, strips control characters except `\n`/`\t`, trims, then checks length. Keep `note()`/`noteUpdate()` in `server/services/validation.ts`, the SQL `CHECK (length(note) <= 200)` and the `BookingForm.tsx` counter consistent. The client renders it as plain text only (never `dangerouslySetInnerHTML`).

## Security Requirements

- **Валидация входных данных.** Считай любой ввод извне (тело HTTP-запроса, query-параметры, строки из SQLite) недоверенным: принимай его как `unknown` и проверяйте тип, формат и границы в `server/services/validation.ts` до использования; никогда не полагайся только на проверки в клиентской форме.
- **Доступ к базе данных.** Используй только параметризованные запросы (`?`); никогда не подставляй пользовательский ввод в SQL через конкатенацию или интерполяцию строк. Держи инварианты на уровне БД (`CHECK`, `prevent_overlap`) и не заменяй их проверками «прочитал, затем вставил».
- **Обращение с секретами.** Никогда не прописывай учётные данные, токены и ключи в коде, тестах и коммитах; считывай их из переменных окружения, а файлы `.env` и базу `data/` держи вне git.
- **Кодирование и экранирование выводимых данных.** Выводи пользовательский текст в клиенте только как обычный текст через React; никогда не используй `dangerouslySetInnerHTML` и не собирай HTML из пользовательских строк.
- **Обработка ошибок.** Возвращай клиенту только безопасные сообщения в формате `{ "error": "..." }`; никогда не отдавайте стек вызовов, SQL-текст и внутренние пути, а неожиданные ошибки логируй на сервере и отвечай общим 500.
- **Проверка зависимостей.** Добавляй новую зависимость только после проверки её необходимости, поддержки и известных уязвимостей; фиксируй версии через lockfile и запускай `npm audit` перед добавлением и обновлением пакетов.

## Test plan

### Scope and risk

- `server/services/`, `server/repositories/`, `server/database/schema.ts` (HIGH risk: validation, overlap prevention, STRICT tables and the `prevent_overlap` trigger) — integration tests against real SQLite (`':memory:'`) + HTTP tests + human review of changes.
- `server/routes/`, `server/controllers/`, `server/middleware/error-handler.ts` (HIGH risk: status codes and the `{ "error": "..." }` body) — HTTP tests over `createApp` + human review.
- `shared/` (`types.ts`, `note.ts`) and `client/lib/date.ts` (MEDIUM risk: shared limits and local-day/DST boundaries) — unit tests under `node:test`.
- `client/features/bookings/BookingForm.tsx`, `client/app/useWorkspaceData.ts` (MEDIUM risk: they duplicate service rules and drive requests) — DOM tests in Vitest + jsdom.
- The rest of `client/components/`, `client/features/`, `client/app/` (LOW risk: markup and composition) — types and lint; add a DOM test once a component grows logic of its own.
- Out of scope: `node_modules/`, `dist/`, `data/` and build configs (`vite.config.ts`, `vitest.config.ts`, `eslint.config.mjs`) — covered by `npm run validate` and `npm run build` passing.

### Types and levels

- Unit and integration (no DOM): `npm run test:node` — `server/tests/*.test.ts` and `client/tests/*.test.ts`.
- Components and hooks (DOM): `npm run test:dom` — `client/**/*.test.tsx` in Vitest + jsdom.
- Test-file layout guard: `npm run test:files` — fails on a test file no runner picks up.
- A single test by name: `node --test --test-name-pattern="HTTP API" server/tests/booking.test.ts`, `npx vitest run -t "серия"`.
- There are no end-to-end tests in this repository. HTTP tests over `createApp` with a real database stand in for them; do not add a browser run or a command for one.

### Scenario coverage

- For every booking rule: a positive case, a negative case and the boundaries — `SLOT` alignment (a multiple and +1 ms), duration (15 min, 12 h, 12 h + 15 min), start in the past/now/future, `note` of length 0, `NOTE_MAX` and `NOTE_MAX + 1`, and the same boundaries for `TITLE_MAX`/`ORGANIZER_MAX`.
- For every input crossing the process boundary — HTTP body, query parameters, rows read from SQLite: at least one malformed-input case (wrong JSON shape, missing `from`/`to`, a span over 32 days, an unknown `resourceId`, a body over 16 kB).
- Overlap is checked both as half-open intervals (`[10:00, 11:00)` and `[11:00, 12:00)` coexist) and concurrently — parallel HTTP requests and independent SQLite connections, so the guarantee stays in the trigger rather than in a read-then-insert check.
- Name input classes rather than listing every individual case.

### Rules and definition of done

- Tests first. Confirm they fail before writing the implementation.
- Never edit a test to make the code pass. Change the code.
- A new non-DOM test is `.test.ts` under `server/tests/` or `client/tests/`; a new DOM test is `.test.tsx` under `client/`. Update `scripts/check-test-files.mjs` together with either runner's globs.
- Definition of done: `npm run validate` succeeds on a clean checkout (types, lint, formatting and both test runners); for client changes also `npm run build`.
