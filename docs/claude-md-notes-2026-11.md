# Claude Code session notes — 2026-11-20

Project: "Место" (React 19 + Express 5 + `node:sqlite`).

---

## Q1. How can I add a new endpoint to the API?

An endpoint passes through four layers: **route → controller → service → repository**. You add code to each layer the endpoint needs, from the bottom up. Worked example: `GET /api/resources/:id`, following the existing code.

### 1. Repository (only if you need new data access)

`ResourceRepository.findById` already exists, so this example doesn't need a new method. If yours does, add it in two places:

- the interface in `../server/services/repositories.ts`
- the SQLite adapter in `../server/repositories/sqlite-resource-repository.ts`

Keep SQL static and pass values through `?` parameters. Lint rejects interpolation inside `prepare`/`exec`:

```ts
// repositories.ts
delete(id: number): void;

// sqlite-resource-repository.ts
delete(id) {
  db.prepare('DELETE FROM resources WHERE id = ?').run(id);
},
```

Turn storage errors such as `UNIQUE constraint` into `RepositoryConflictError`. Don't throw `AppError` from here.

### 2. Service: validation and business rules

`../server/services/resource-service.ts`. Take input as `unknown` and validate it with the helpers in `validation.ts`. Throw `AppError` with `'validation'`, `'notFound'` or `'conflict'`, with the message in Russian:

```ts
get(id: unknown) {
  const resource = resources.findById(positiveId(id));
  if (!resource) throw new AppError('notFound', 'Ресурс не найден.');
  return resource;
},
```

(Add `positiveId` to the import from `./validation.ts`.) The service must not import Express or SQLite. `ResourceService` is `ReturnType<typeof createResourceService>`, so the new method shows up in the type automatically.

### 3. Controller: HTTP adapter

`../server/controllers/resource-controller.ts`. It reads params, calls the service and sets the status. This step uses the same id parsing as `bookings.cancel`:

```ts
const get: RequestHandler<{ id: string }> = (req, res) => {
  res.json(service.get(/^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN));
};
return { list, create, get };
```

You don't need `try/catch`. Express 5 sends thrown errors to `error-handler.ts`, which maps them to 400/404/409 and the `{ "error": "..." }` format.

### 4. Route

`../server/routes/api.ts`. Register it **before** the fallback `router.use(...)`. Anything registered after the fallback is never reached:

```ts
router.get('/resources/:id', resources.get);
```

### 5. Wiring

If you only add a method to an existing service, `container.ts` and `app.ts` don't change. If you add a new resource type, you need to:

- create its repository, service and controller files following the same patterns
- wire the repository into the service in `createServices` (`../server/container.ts`)
- create the controller in `createApiRouter`

### 6. Tests

Add cases to `../server/tests/booking.test.ts`. Tests use the real composition (`openDatabase(':memory:')` + `createServices`). For HTTP behavior, follow the existing `HTTP API` test, which runs `createApp(services).listen(0, '127.0.0.1')` and calls the API with `fetch`:

```ts
assert.equal((await fetch(`${url}/resources/1`)).status, 200);
assert.equal((await fetch(`${url}/resources/999`)).status, 404);
assert.equal((await fetch(`${url}/resources/abc`)).status, 400);
```

Test names are in Russian.

### 7. Check and use it

- Run `npm run validate`.
- To call it from the client, use the fetch wrapper in `../client/lib/api.ts`. It already shows the server's error message.
- If the endpoint changes the booking rules, keep three places in sync: service validation, the SQL `CHECK` constraints in `schema.ts`, and the validation in `BookingForm.tsx`.

---

## Q2. What kind of tests do we have at the moment in the project?

All tests are server-side, in one file: `../server/tests/booking.test.ts`. They use Node's built-in `node:test` and `node:assert/strict`, with no Jest or Vitest. There are 7 tests and all of them passed when run with `npm test` on 2026-11-20. There are no client tests at all.

### How they're set up

- Before each test, a new in-memory database is built with the same setup as production: `openDatabase(':memory:')` + `createServices(db)`. Nothing is mocked.
- Booking calls pass a fixed `now` (1 January 2030), so time-based rules give the same result on every run.
- Errors are checked by their `AppError.code` (`validation`, `notFound`, `conflict`) using a `hasCode()` helper. The message text isn't checked.

### What's covered

**Service + database tests (5)** call `services.*` directly:

1. **Create a booking**: spaces are trimmed from title and organizer, `createdAt` is set, and the row is saved in SQLite.
2. **Overlaps**: five kinds of overlapping intervals are rejected with `conflict`. Bookings that only touch (half-open intervals) and bookings on another resource are allowed.
3. **Booking validation**: past start, times not on a 15-min slot, zero length, longer than 12 h, wrong types, empty title or organizer, non-integer `resourceId`, unknown resource (`notFound`), non-object body.
4. **Cancellation**: cancelling frees the slot for rebooking, a finished booking can't be cancelled, and an unknown id gives `notFound`.
5. **Resources**: description defaults to empty, duplicate names give `conflict`, plus invalid capacity, equipment with capacity ≠ 1, and an unknown `kind`.

**Concurrency tests (1)**:

6. **Two separate SQLite connections** to one temp file: the `prevent_overlap` trigger still blocks the second connection's booking, and the slot can be booked again after a cancel.

**HTTP tests (1)** start a real Express server on a random port and call it with `fetch`:

7. Several things in one test:
   - 8 identical `POST /bookings` sent at once return exactly one 201 and seven 409.
   - A booking that crosses midnight is returned by `GET /bookings`, and the `resourceId` filter works.
   - `DELETE` returns 204 the first time and 404 the second time.
   - Bad query params return 400, an unknown API route returns 404, and malformed JSON returns 400.

### Gaps

- **Client:** no component, hook or `../client/lib/date.ts` tests.
- **HTTP:** nothing calls `GET`/`POST /api/resources` or checks the 413 for bodies over 16 kB.
- **`GET /bookings` validation:** missing `from`/`to` and spans over 32 days are never tested.
- **Fake repositories:** the service factories accept any repository, but every test uses SQLite.
- **Production mode:** serving `../dist` and the SPA fallback in `server/index.ts` aren't tested.

The file is named `booking.test.ts`, but it also holds the resource and HTTP tests. `npm test` runs every `server/tests/*.test.ts`, so it can be split into several files and they'll all still run.
