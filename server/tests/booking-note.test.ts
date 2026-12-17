import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { createApp } from '../app.ts';
import { createServices } from '../container.ts';
import type { Services } from '../container.ts';
import { openDatabase } from '../database/connection.ts';
import type { ErrorCode } from '../errors.ts';
import { AppError } from '../errors.ts';
import { createSqliteBookingRepository } from '../repositories/sqlite-booking-repository.ts';
import { createBookingService } from '../services/booking-service.ts';
import type { BookingRepository, ResourceRepository } from '../services/repositories.ts';
import { NOTE_MAX, SLOT } from '../../shared/types.ts';

// Редактирование заметки: PATCH /api/bookings/:id меняет только note.

const now = Date.UTC(2030, 0, 1);
const HOUR = 3600000;
const start = now + 10 * HOUR;
const valid = { resourceId: 1, title: 'Планирование', organizer: 'Анна', start, end: start + HOUR };

const NOTE_MESSAGE = `Заметка: не более ${NOTE_MAX} символов.`;
const ID_MESSAGE = 'Некорректный идентификатор ресурса или бронирования.';
const BODY_MESSAGE = 'Передайте заметку в поле note. Другие поля изменить нельзя.';
const FINISHED_MESSAGE = 'Заметку завершённой встречи изменить нельзя.';
const TYPE_MESSAGE = 'Заметка должна быть строкой.';
const NOT_FOUND_MESSAGE = 'Бронирование не найдено.';

let db: DatabaseSync;
let services: Services;
beforeEach(() => {
  db = openDatabase(':memory:');
  services = createServices(db);
});
afterEach(() => db.close());

const fails = (code: ErrorCode, message: string) => (error: unknown) => {
  assert.ok(error instanceof AppError, 'ожидается AppError');
  assert.equal(error.code, code);
  assert.equal(error.message, message);
  return true;
};
const storedNote = (id: number) =>
  db.prepare('SELECT note FROM bookings WHERE id = ?').get(id)?.note;

void test('updateNote: меняет только заметку и возвращает обновлённую бронь', () => {
  const booking = services.bookings.create({ ...valid, note: 'Старая' }, now);
  const updated = services.bookings.updateNote(booking.id, { note: '  Новая  ' }, now);
  assert.deepEqual({ ...updated }, { ...booking, note: 'Новая' });
  assert.equal(storedNote(booking.id), 'Новая');
});

void test('updateNote: границы NOTE_MAX — 0, NOTE_MAX, NOTE_MAX + 1', () => {
  const booking = services.bookings.create({ ...valid, note: 'Было' }, now);
  assert.equal(services.bookings.updateNote(booking.id, { note: '' }, now).note, '');
  const max = 'я'.repeat(NOTE_MAX);
  assert.equal(services.bookings.updateNote(booking.id, { note: max }, now).note, max);
  assert.throws(
    () => services.bookings.updateNote(booking.id, { note: 'я'.repeat(NOTE_MAX + 1) }, now),
    fails('validation', NOTE_MESSAGE),
  );
  assert.equal(storedNote(booking.id), max, 'отклонённое значение не сохраняется');
});

void test('updateNote: длина считается после нормализации, как при создании', () => {
  const booking = services.bookings.create(valid, now);
  const padded = `  ${'a'.repeat(NOTE_MAX)}\n\t `;
  assert.equal(
    services.bookings.updateNote(booking.id, { note: padded }, now).note.length,
    NOTE_MAX,
  );
  const crlf = `${'a'.repeat(NOTE_MAX / 2 - 1)}\r\n${'b'.repeat(NOTE_MAX / 2)}`;
  assert.equal(services.bookings.updateNote(booking.id, { note: crlf }, now).note.length, NOTE_MAX);
  const control = `${'a'.repeat(NOTE_MAX)}\u0000\u0007`;
  assert.equal(
    services.bookings.updateNote(booking.id, { note: control }, now).note,
    'a'.repeat(NOTE_MAX),
  );
});

void test('updateNote: тело — не объект, без note, с другими полями', () => {
  const booking = services.bookings.create({ ...valid, note: 'Было' }, now);
  for (const body of [null, 'note', 42, []]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, body, now),
      fails('validation', 'Ожидается JSON-объект.'),
    );
  }
  for (const body of [
    {},
    { title: 'Другое' },
    { note: 'x', title: 'Другое' },
    { note: 'x', end: 0 },
  ]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, body, now),
      fails('validation', BODY_MESSAGE),
    );
  }
  assert.deepEqual(
    { ...db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id) },
    {
      ...booking,
    },
  );
});

void test('updateNote: не-строка в note — validation, а не текст "null"', () => {
  const booking = services.bookings.create({ ...valid, note: 'Было' }, now);
  for (const value of [null, 5, true, {}, ['x']]) {
    assert.throws(
      () => services.bookings.updateNote(booking.id, { note: value }, now),
      fails('validation', TYPE_MESSAGE),
    );
  }
  assert.equal(storedNote(booking.id), 'Было');
});

void test('updateNote: условие «не завершена» проверяется в самой записи, без чтения до неё', () => {
  const calls: string[] = [];
  const found = { id: 7, end: now + HOUR };
  const service = (afterMiss: unknown) =>
    createBookingService(
      {
        updateNote(id: number, note: string, at: number) {
          calls.push(`update ${id} ${note} ${at}`);
          return undefined;
        },
        findById(id: number) {
          calls.push(`find ${id}`);
          return afterMiss;
        },
      } as unknown as BookingRepository,
      {} as Pick<ResourceRepository, 'findById'>,
    );
  // Бронь исчезла между запросом и записью (параллельная отмена) — 404.
  assert.throws(
    () => service(undefined).updateNote(7, { note: 'x' }, now),
    fails('notFound', NOT_FOUND_MESSAGE),
  );
  assert.deepEqual(calls, [`update 7 x ${now}`, 'find 7']);
  // Запись не прошла, бронь есть — значит, встреча уже завершена.
  calls.length = 0;
  assert.throws(
    () => service({ ...found, end: now }).updateNote(7, { note: 'x' }, now),
    fails('validation', FINISHED_MESSAGE),
  );
  assert.deepEqual(calls, [`update 7 x ${now}`, 'find 7']);
});

void test('SQLite updateNote: не трогает завершённую и отсутствующую бронь', () => {
  const booking = services.bookings.create({ ...valid, note: 'Было' }, now);
  const repo = createSqliteBookingRepository(db);
  assert.equal(repo.updateNote(booking.id, 'x', booking.end), undefined);
  assert.equal(repo.updateNote(999, 'x', now), undefined);
  assert.equal(storedNote(booking.id), 'Было');
  assert.equal(repo.updateNote(booking.id, 'x', booking.end - 1)?.note, 'x');
});

void test('updateNote: независимые соединения — отмена в одном, правка в другом даёт 404', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-note-'));
  const first = openDatabase(join(dir, 'db.sqlite'));
  const second = openDatabase(join(dir, 'db.sqlite'));
  try {
    const a = createServices(first);
    const b = createServices(second);
    const booking = a.bookings.create(valid, now);
    b.bookings.cancel(booking.id, now);
    assert.throws(
      () => a.bookings.updateNote(booking.id, { note: 'x' }, now),
      fails('notFound', NOT_FOUND_MESSAGE),
    );
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('updateNote: неверный id раньше тела; не найдено — notFound', () => {
  for (const id of ['1', 0, -1, 1.5, NaN, null, undefined]) {
    assert.throws(
      () => services.bookings.updateNote(id, 'не объект', now),
      fails('validation', ID_MESSAGE),
    );
  }
  assert.throws(
    () => services.bookings.updateNote(999, { note: 'x' }, now),
    fails('notFound', 'Бронирование не найдено.'),
  );
  assert.throws(
    () => services.bookings.updateNote(999, { note: 'x'.repeat(NOTE_MAX + 1) }, now),
    fails('validation', NOTE_MESSAGE),
    'ошибка тела выигрывает у отсутствующей брони',
  );
});

void test('updateNote: завершённая встреча — validation, идущая — можно', () => {
  const booking = services.bookings.create(valid, now);
  assert.throws(
    () => services.bookings.updateNote(booking.id, { note: 'x' }, booking.end),
    fails('validation', FINISHED_MESSAGE),
  );
  assert.equal(storedNote(booking.id), '');
  assert.equal(services.bookings.updateNote(booking.id, { note: 'x' }, booking.end - 1).note, 'x');
});

void test('updateNote: в серии меняется только выбранная встреча', () => {
  const [first, second] = services.bookings.createSeries(
    { ...valid, note: 'Общая', count: 2 },
    now,
  );
  services.bookings.updateNote(second.id, { note: 'Своя' }, now);
  assert.equal(storedNote(first.id), 'Общая');
  assert.equal(storedNote(second.id), 'Своя');
});

void test('HTTP API: PATCH /api/bookings/:id — 200, 400, 404, 413 в формате { error }', async () => {
  const future = Math.ceil(Date.now() / SLOT) * SLOT + 24 * HOUR;
  const booking = services.bookings.create({ ...valid, start: future, end: future + HOUR });
  const server: Server = createApp(services).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const patch = (path: string, body: string) =>
    fetch(`http://127.0.0.1:${port}/api/bookings${path}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body,
    });
  try {
    const ok = await patch(`/${booking.id}`, JSON.stringify({ note: 'Взять проектор' }));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ...booking, note: 'Взять проектор' });

    const max = await patch(`/${booking.id}`, JSON.stringify({ note: 'x'.repeat(NOTE_MAX) }));
    assert.equal(max.status, 200);

    const cases: [string, string, number, string][] = [
      [`/${booking.id}`, JSON.stringify({ note: 'x'.repeat(NOTE_MAX + 1) }), 400, NOTE_MESSAGE],
      [`/${booking.id}`, JSON.stringify({ note: 'x', title: 'y' }), 400, BODY_MESSAGE],
      [`/${booking.id}`, '{"note":', 400, ''],
      ['/abc', JSON.stringify({ note: 'x' }), 400, ID_MESSAGE],
      ['/999', JSON.stringify({ note: 'x' }), 404, 'Бронирование не найдено.'],
      ['', JSON.stringify({ note: 'x' }), 404, 'API-маршрут не найден.'],
      [`/${booking.id}`, JSON.stringify({ note: null }), 400, TYPE_MESSAGE],
      [`/${booking.id}`, JSON.stringify({ note: 'x'.repeat(17 * 1024) }), 413, ''],
    ];
    for (const [path, body, status, message] of cases) {
      const response = await patch(path, body);
      assert.equal(response.status, status, `${path} ${body.slice(0, 30)}`);
      const json = (await response.json()) as { error?: unknown };
      assert.equal(typeof json.error, 'string');
      if (message) assert.equal(json.error, message);
    }
    const plain = await fetch(`http://127.0.0.1:${port}/api/bookings/${booking.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'text/plain' },
      body: 'note',
    });
    assert.equal(plain.status, 400);
    assert.deepEqual(await plain.json(), { error: 'Ожидается JSON-объект.' });
    assert.equal(storedNote(booking.id), 'x'.repeat(NOTE_MAX));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
