import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createApp } from '../app.ts';
import { createServices } from '../container.ts';
import type { Services } from '../container.ts';
import type { ErrorCode } from '../errors.ts';
import { AppError } from '../errors.ts';
import { openDatabase } from '../database/connection.ts';
import type { Booking } from '../../shared/types.ts';
import { SLOT } from '../../shared/types.ts';

const now = Date.UTC(2030, 0, 1);
const start = now + 10 * 3600000;
const input = {
  resourceId: 1,
  title: ' Планирование ',
  organizer: ' Анна ',
  start,
  end: start + 3600000,
};
let db: DatabaseSync;
let services: Services;
beforeEach(() => {
  db = openDatabase(':memory:');
  services = createServices(db);
});
afterEach(() => db.close());
const hasCode = (code: ErrorCode) => (error: unknown) =>
  error instanceof AppError && error.code === code;

void test('создаёт бронирование, убирает пробелы и сохраняет его в БД', () => {
  const booking = services.bookings.create(input, now);
  assert.equal(booking.title, 'Планирование');
  assert.equal(booking.organizer, 'Анна');
  assert.equal(booking.createdAt, now);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM bookings').get()?.count, 1);
});

void test('отклоняет все виды пересечений, разрешает соседние интервалы и другой ресурс', () => {
  services.bookings.create(input, now);
  for (const [offset, length] of [
    [0, 4],
    [-1, 2],
    [3, 2],
    [1, 2],
    [-1, 6],
  ]) {
    assert.throws(
      () =>
        services.bookings.create(
          { ...input, start: start + offset * SLOT, end: start + (offset + length) * SLOT },
          now,
        ),
      hasCode('conflict'),
    );
  }
  services.bookings.create({ ...input, start: start - SLOT, end: start }, now);
  services.bookings.create({ ...input, start: input.end, end: input.end + SLOT }, now);
  services.bookings.create({ ...input, resourceId: 2 }, now);
});

void test('проверяет время, длительность, обязательные поля и существование ресурса', () => {
  for (const patch of [
    { start: now - SLOT },
    { start: start + 1 },
    { end: start },
    { end: start + 13 * 3600000 },
    { start: '2030-01-01' },
    { end: null },
    { title: ' ' },
    { organizer: '' },
    { resourceId: 1.5 },
  ])
    assert.throws(
      () => services.bookings.create({ ...input, ...patch }, now),
      hasCode('validation'),
    );
  assert.throws(
    () => services.bookings.create({ ...input, resourceId: 999 }, now),
    hasCode('notFound'),
  );
  assert.throws(() => services.bookings.create(null, now), hasCode('validation'));
});

void test('отмена освобождает интервал, завершённые встречи сохраняются', () => {
  const booking = services.bookings.create(input, now);
  assert.throws(() => services.bookings.cancel(booking.id, input.end), hasCode('validation'));
  services.bookings.cancel(booking.id, now);
  services.bookings.create(input, now);
  assert.throws(() => services.bookings.cancel(999, now), hasCode('notFound'));
});

void test('ресурсы валидируются, одинаковые названия отклоняются', () => {
  const resource = { name: 'Новая', kind: 'room', capacity: 4, location: 'Первый этаж' };
  assert.equal(services.resources.create(resource).description, '');
  assert.throws(() => services.resources.create(resource), hasCode('conflict'));
  assert.throws(
    () => services.resources.create({ ...resource, capacity: 0 }),
    hasCode('validation'),
  );
  assert.throws(
    () => services.resources.create({ ...resource, kind: 'equipment', capacity: 2 }),
    hasCode('validation'),
  );
  assert.throws(
    () => services.resources.create({ ...resource, kind: 'other' }),
    hasCode('validation'),
  );
});

void test('ограничение пересечений работает между независимыми подключениями SQLite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  const first = openDatabase(join(dir, 'test.sqlite'));
  const second = openDatabase(join(dir, 'test.sqlite'));
  try {
    createServices(first).bookings.create(input, now);
    assert.throws(() => createServices(second).bookings.create(input, now), hasCode('conflict'));
    createServices(first).bookings.cancel(1, now);
    assert.doesNotThrow(() => createServices(second).bookings.create(input, now));
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true });
  }
});

void test('HTTP API: конкурирующие запросы, выборка через полночь, отмена и ошибки', async () => {
  const server = createApp(services).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/api`;
  const midnight = new Date();
  midnight.setDate(midnight.getDate() + 2);
  midnight.setHours(0, 0, 0, 0);
  const boundary = midnight.getTime();
  const body = { ...input, start: boundary - SLOT, end: boundary + SLOT };
  try {
    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        fetch(`${url}/bookings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    );
    assert.deepEqual(
      responses.map((response) => response.status).sort(),
      [201, 409, 409, 409, 409, 409, 409, 409],
    );
    const list = (await fetch(`${url}/bookings?from=${boundary}&to=${boundary + 86400000}`).then(
      (response) => response.json(),
    )) as Booking[];
    assert.equal(list.length, 1);
    assert.equal(list[0].start, boundary - SLOT);
    const other: unknown = await fetch(
      `${url}/bookings?from=${boundary}&to=${boundary + 86400000}&resourceId=2`,
    ).then((response) => response.json());
    assert.deepEqual(other, []);
    assert.equal((await fetch(`${url}/bookings/${list[0].id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await fetch(`${url}/bookings/${list[0].id}`, { method: 'DELETE' })).status, 404);
    assert.equal((await fetch(`${url}/bookings?from=no&to=1`)).status, 400);
    assert.equal((await fetch(`${url}/unknown`)).status, 404);
    const malformed = await fetch(`${url}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad',
    });
    assert.equal(malformed.status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
