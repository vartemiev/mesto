import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { createApp } from '../app.ts';
import { createServices } from '../container.ts';
import type { Services } from '../container.ts';
import { openDatabase } from '../database/connection.ts';
import type { ErrorCode } from '../errors.ts';
import { AppError } from '../errors.ts';
import type { Booking } from '../../shared/types.ts';
import { NOTE_MAX, SLOT } from '../../shared/types.ts';

// Редактирование заметки: PATCH /api/bookings/:id меняет только note.

const now = Date.UTC(2030, 0, 1);
const HOUR = 3600000;
const valid = {
  resourceId: 1,
  title: 'Планирование',
  organizer: 'Анна',
  start: now + 10 * HOUR,
  end: now + 11 * HOUR,
};

const NOTE_MESSAGE = `Заметка: не более ${NOTE_MAX} символов.`;
const ID_MESSAGE = 'Некорректный идентификатор ресурса или бронирования.';
const ONLY_NOTE_MESSAGE = 'Можно изменить только заметку: передайте поле note.';
const NOTE_TYPE_MESSAGE = 'Заметка должна быть строкой.';

let db: DatabaseSync;
let services: Services;
beforeEach(() => {
  db = openDatabase(':memory:');
  services = createServices(db);
});
afterEach(() => db.close());

const fails = (code: ErrorCode, message?: string) => (error: unknown) => {
  assert.ok(error instanceof AppError, 'ожидается AppError');
  assert.equal(error.code, code);
  if (message !== undefined) assert.equal(error.message, message);
  return true;
};
const storedNote = (id: number) =>
  db.prepare('SELECT note FROM bookings WHERE id = ?').get(id)?.note;

void test('updateNote: границы NOTE_MAX — 0, NOTE_MAX и NOTE_MAX + 1', () => {
  const booking = services.bookings.create({ ...valid, note: 'исходная' }, now);

  assert.equal(services.bookings.updateNote(booking.id, { note: '' }, now).note, '');
  assert.equal(storedNote(booking.id), '');

  const max = 'я'.repeat(NOTE_MAX);
  assert.equal(services.bookings.updateNote(booking.id, { note: max }, now).note, max);
  assert.equal(storedNote(booking.id), max);

  assert.throws(
    () => services.bookings.updateNote(booking.id, { note: 'я'.repeat(NOTE_MAX + 1) }, now),
    fails('validation', NOTE_MESSAGE),
  );
  assert.equal(storedNote(booking.id), max, 'при ошибке заметка не меняется');
});

void test('updateNote: длина считается после нормализации и trim', () => {
  const booking = services.bookings.create(valid, now);
  const padded = `  ${'a'.repeat(NOTE_MAX)}\u0007  `;
  assert.equal(
    services.bookings.updateNote(booking.id, { note: padded }, now).note.length,
    NOTE_MAX,
  );
  const crlf = `${'a'.repeat(NOTE_MAX - 1)}\r\n`;
  assert.equal(
    services.bookings.updateNote(booking.id, { note: crlf }, now).note.length,
    NOTE_MAX - 1,
  );
  assert.equal(
    services.bookings.updateNote(booking.id, { note: 'строка 1\r\nстрока 2' }, now).note,
    'строка 1\nстрока 2',
  );
});

void test('updateNote: меняет только note, остальные поля брони сохраняются', () => {
  const booking = services.bookings.create({ ...valid, note: 'было' }, now);
  const updated = services.bookings.updateNote(booking.id, { note: ' стало ' }, now);
  // Строки node:sqlite имеют null-прототип: сравниваем поля, а не прототипы.
  assert.deepEqual({ ...updated }, { ...booking, note: 'стало' });
});

void test('updateNote: тело — не объект, без note или с другими полями', () => {
  const booking = services.bookings.create({ ...valid, note: 'было' }, now);
  for (const body of [null, 'note', [], 42]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, body, now),
      fails('validation', 'Ожидается JSON-объект.'),
    );
  }
  for (const body of [
    {},
    { title: 'Другое' },
    { note: 'x', title: 'Другое' },
    { note: 'x', start: 1 },
  ]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, body, now),
      fails('validation', ONLY_NOTE_MESSAGE),
    );
  }
  assert.equal(storedNote(booking.id), 'было');
});

void test('updateNote: не-строковая заметка отклоняется, очистка — через пустую строку', () => {
  const booking = services.bookings.create({ ...valid, note: 'было' }, now);
  for (const value of [null, 42, true, {}, [], ['x']]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, { note: value }, now),
      fails('validation', NOTE_TYPE_MESSAGE),
    );
  }
  assert.equal(storedNote(booking.id), 'было');
  assert.equal(services.bookings.updateNote(booking.id, { note: '' }, now).note, '');
});

void test('updateNote: меняется только одна бронь серии', () => {
  const series = services.bookings.createSeries({ ...valid, note: 'серия', count: 3 }, now);
  const [first, second, third] = series;
  assert.ok(first && second && third);
  services.bookings.updateNote(second.id, { note: 'только вторая' }, now);
  assert.equal(storedNote(first.id), 'серия');
  assert.equal(storedNote(second.id), 'только вторая');
  assert.equal(storedNote(third.id), 'серия');
});

void test('updateNote: неверный id, не найдено, завершённая и ещё идущая встреча', () => {
  for (const id of ['1', 0, -1, 1.5, NaN, null, undefined]) {
    assert.throws(
      () => services.bookings.updateNote(id, { note: 'x' }, now),
      fails('validation', ID_MESSAGE),
    );
  }
  assert.throws(
    () => services.bookings.updateNote(999, { note: 'x' }, now),
    fails('notFound', 'Бронирование не найдено.'),
  );
  const booking = services.bookings.create(valid, now);
  assert.throws(
    () => services.bookings.updateNote(booking.id, { note: 'x' }, booking.end),
    fails('validation', 'Завершённую встречу нельзя изменить.'),
  );
  assert.equal(
    services.bookings.updateNote(booking.id, { note: 'идёт' }, booking.end - 1).note,
    'идёт',
  );
});

void test('updateNote: ошибка тела раньше поиска брони', () => {
  assert.throws(
    () => services.bookings.updateNote(999, { note: 'я'.repeat(NOTE_MAX + 1) }, now),
    fails('validation', NOTE_MESSAGE),
  );
});

// --- HTTP ---

let server: Server;
let base: string;
async function startServer() {
  server = createApp(services).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
}
async function stopServer() {
  await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
}
const patch = (path: string, body: string) =>
  fetch(`${base}${path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
const futureBooking = () => {
  const start = Math.ceil((Date.now() + 24 * HOUR) / SLOT) * SLOT;
  return services.bookings.create({ ...valid, start, end: start + HOUR, note: 'было' });
};

void test('HTTP PATCH /api/bookings/:id: 200 и границы NOTE_MAX', async () => {
  await startServer();
  try {
    const booking = futureBooking();
    const max = 'я'.repeat(NOTE_MAX);
    let res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: max }));
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()) as Booking, { ...booking, note: max });

    res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: '' }));
    assert.equal(res.status, 200);
    assert.equal(((await res.json()) as Booking).note, '');

    res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: `${max}я` }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: NOTE_MESSAGE });
    assert.equal(storedNote(booking.id), '');
  } finally {
    await stopServer();
  }
});

void test('HTTP PATCH /api/bookings/:id: 400 на некорректный id и тело, 404 на неизвестную бронь', async () => {
  await startServer();
  try {
    const booking = futureBooking();
    let res = await patch('/bookings/abc', JSON.stringify({ note: 'x' }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: ID_MESSAGE });

    res = await patch('/bookings/999', JSON.stringify({ note: 'x' }));
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Бронирование не найдено.' });

    res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: 'x', title: 'Другое' }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: ONLY_NOTE_MESSAGE });

    res = await patch(`/bookings/${booking.id}`, '{"note":');
    assert.equal(res.status, 400);
    assert.ok(typeof ((await res.json()) as { error?: unknown }).error === 'string');

    res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: 'x'.repeat(17 * 1024) }));
    assert.equal(res.status, 413);
    assert.equal(storedNote(booking.id), 'было');
  } finally {
    await stopServer();
  }
});

void test('HTTP PATCH /api/bookings/:id: 400 на завершённую встречу', async () => {
  await startServer();
  try {
    const start = Math.floor((Date.now() - 24 * HOUR) / SLOT) * SLOT;
    const booking = services.bookings.create(
      { ...valid, start, end: start + HOUR, note: 'было' },
      start - HOUR,
    );
    const res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: 'x' }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Завершённую встречу нельзя изменить.' });
    assert.equal(storedNote(booking.id), 'было');
  } finally {
    await stopServer();
  }
});

void test('HTTP PATCH /api/bookings/:id: тело не объект, без Content-Type, не-строковая заметка', async () => {
  await startServer();
  try {
    const booking = futureBooking();
    let res = await patch(`/bookings/${booking.id}`, '[]');
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Ожидается JSON-объект.' });

    // Примитивы верхнего уровня отклоняет express.json (strict) ещё до сервиса.
    for (const body of ['"x"', 'null']) {
      res = await patch(`/bookings/${booking.id}`, body);
      assert.equal(res.status, 400, body);
      assert.deepEqual(await res.json(), {
        error: 'Некорректный JSON или слишком большой запрос.',
      });
    }

    res = await fetch(`${base}/bookings/${booking.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ note: 'x' }),
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'Ожидается JSON-объект.' });

    res = await patch(`/bookings/${booking.id}`, JSON.stringify({ note: null }));
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: NOTE_TYPE_MESSAGE });
    assert.equal(storedNote(booking.id), 'было');
  } finally {
    await stopServer();
  }
});

void test('HTTP PATCH /api/bookings/:id: id 0, дробный и отрицательный → 400', async () => {
  await startServer();
  try {
    for (const id of ['0', '1.5', '-1', '1e3']) {
      const res = await patch(`/bookings/${id}`, JSON.stringify({ note: 'x' }));
      assert.equal(res.status, 400, id);
      assert.deepEqual(await res.json(), { error: ID_MESSAGE });
    }
  } finally {
    await stopServer();
  }
});
