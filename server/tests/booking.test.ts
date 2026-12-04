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
import { AppError, RepositoryConflictError } from '../errors.ts';
import { createSqliteBookingRepository } from '../repositories/sqlite-booking-repository.ts';
import { openDatabase } from '../database/connection.ts';
import type { Booking } from '../../shared/types.ts';
import { SLOT, WEEK } from '../../shared/types.ts';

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
let slotIndex = 0;
beforeEach(() => {
  slotIndex = 0;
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

const seriesInput = { ...input, count: 3 };
const bookingCount = () => db.prepare('SELECT COUNT(*) AS count FROM bookings').get()?.count;

void test('серия: создаёт встречи со сдвигом ровно в неделю, остальные поля совпадают', () => {
  const series = services.bookings.createSeries(seriesInput, now);
  assert.equal(series.length, 3);
  series.forEach((booking, i) => {
    assert.equal(booking.start, start + i * WEEK);
    assert.equal(booking.end, start + 3600000 + i * WEEK);
    assert.equal(booking.title, 'Планирование');
    assert.equal(booking.organizer, 'Анна');
    assert.equal(booking.resourceId, 1);
    assert.equal(booking.createdAt, now);
  });
  assert.equal(bookingCount(), 3);
});

void test('серия: максимум 8 встреч, последняя через 49 дней', () => {
  const series = services.bookings.createSeries({ ...seriesInput, count: 8 }, now);
  assert.equal(series.length, 8);
  assert.equal(series[7].start - series[0].start, 49 * 86400000);
});

void test('серия: встречи видны в расписании по неделям и отменяются по одной', () => {
  const series = services.bookings.createSeries(seriesInput, now);
  for (const [i, booking] of series.entries()) {
    const from = start + i * WEEK - SLOT;
    const found = services.bookings.list({ from: String(from), to: String(from + 86400000) });
    assert.deepEqual(
      found.map((item) => item.id),
      [booking.id],
    );
  }
  services.bookings.cancel(series[1].id, now);
  assert.deepEqual(
    db
      .prepare('SELECT id FROM bookings ORDER BY id')
      .all()
      .map((row) => row.id),
    [series[0].id, series[2].id],
  );
});

void test('серия: касание концами с чужой бронью не считается пересечением', () => {
  services.bookings.create({ ...input, start: start + WEEK, end: start + WEEK + 3600000 }, now);
  const touching = { ...seriesInput, start: start + 3600000, end: start + 7200000 };
  assert.equal(services.bookings.createSeries(touching, now).length, 3);
});

void test('серия: неверное количество встреч — 400, ничего не создаётся', () => {
  for (const count of [undefined, 1.5, '3', 1, 0, 9, 12, null]) {
    assert.throws(
      () => services.bookings.createSeries({ ...input, count }, now),
      (error: unknown) =>
        hasCode('validation')(error) &&
        error instanceof Error &&
        error.message === 'Количество встреч в серии — от 2 до 8.',
    );
  }
  assert.equal(bookingCount(), 0);
});

void test('серия: базовые ошибки совпадают с одиночным бронированием', () => {
  for (const bad of [
    { end: start + 3600001 },
    { start: now - 3600000, end: now },
    { title: '  ' },
    { end: start + 13 * 3600000 },
  ]) {
    const single = (() => {
      try {
        services.bookings.create({ ...input, ...bad }, now);
      } catch (error) {
        return error;
      }
    })();
    assert.ok(single instanceof AppError);
    assert.throws(
      () => services.bookings.createSeries({ ...seriesInput, ...bad }, now),
      (error: unknown) =>
        error instanceof AppError && error.code === single.code && error.message === single.message,
    );
  }
  assert.equal(bookingCount(), 0);
});

void test('серия: несуществующий ресурс — 404', () => {
  assert.throws(
    () => services.bookings.createSeries({ ...seriesInput, resourceId: 999 }, now),
    hasCode('notFound'),
  );
});

void test('серия: конфликт называет номер встречи и откатывает всю серию', () => {
  const blocker = {
    ...input,
    start: start + 2 * WEEK + SLOT * 2,
    end: start + 2 * WEEK + SLOT * 6,
  };
  services.bookings.create(blocker, now);
  assert.throws(
    () => services.bookings.createSeries({ ...seriesInput, count: 5 }, now),
    (error: unknown) =>
      hasCode('conflict')(error) &&
      error instanceof Error &&
      error.message ===
        'Встреча 3 из 5 пересекается с существующим бронированием. Серия не создана.',
  );
  assert.equal(bookingCount(), 1);
  services.bookings.cancel(1, now);
  services.bookings.create({ ...input, start: start - SLOT, end: start + SLOT }, now);
  assert.throws(
    () => services.bookings.createSeries(seriesInput, now),
    (error: unknown) => error instanceof Error && error.message.startsWith('Встреча 1 из 3'),
  );
  assert.equal(bookingCount(), 1);
});

void test('HTTP API: серия, формат ответа и параллельные серии через разные соединения', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  const first = openDatabase(join(dir, 'test.sqlite'));
  const second = openDatabase(join(dir, 'test.sqlite'));
  const servers = [first, second].map((connection) =>
    createApp(createServices(connection)).listen(0, '127.0.0.1'),
  );
  try {
    await Promise.all(servers.map((server) => once(server, 'listening')));
    const urls = servers.map((server) => {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      return `http://127.0.0.1:${address.port}/api`;
    });
    const post = (url: string, path: string, body: unknown) =>
      fetch(`${url}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const single = await post(urls[0], '/bookings', {
      ...input,
      start: start + 30 * 86400000,
      end: start + 30 * 86400000 + 3600000,
    });
    assert.equal(single.status, 201);
    assert.ok(!Array.isArray(await single.json()));
    const racing = await Promise.all([
      post(urls[0], '/bookings/series', { ...seriesInput, count: 4 }),
      post(urls[1], '/bookings/series', {
        ...seriesInput,
        start: start + WEEK,
        end: start + WEEK + 3600000,
        count: 4,
      }),
    ]);
    assert.deepEqual(racing.map((response) => response.status).sort(), [201, 409]);
    const winner = racing.find((response) => response.status === 201);
    const created = (await winner?.json()) as Booking[];
    assert.equal(created.length, 4);
    const total = first.prepare('SELECT COUNT(*) AS count FROM bookings').get()?.count;
    assert.equal(total, 5);
  } finally {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
    first.close();
    second.close();
    rmSync(dir, { recursive: true });
  }
});

void test('архив: флаг, фильтр списка и идемпотентный PATCH', () => {
  assert.ok(services.resources.list().every((item) => item.archived === false));
  const archived = services.resources.setArchived(2, { archived: true });
  assert.equal(archived.archived, true);
  assert.equal(archived.name, 'Тихая');
  assert.deepEqual(
    services.resources.list().map((item) => item.id),
    [1, 3, 4],
  );
  assert.deepEqual(
    services.resources.list({ archived: 'true' }).map((item) => item.id),
    [2],
  );
  assert.equal(services.resources.list({ archived: 'all' }).length, 4);
  assert.equal(services.resources.setArchived(2, { archived: true }).archived, true);
  assert.equal(services.resources.setArchived(2, { archived: false }).archived, false);
  assert.throws(() => services.resources.list({ archived: 'yes' }), hasCode('validation'));
  assert.throws(
    () => services.resources.setArchived(2, { archived: 'yes' }),
    hasCode('validation'),
  );
  assert.throws(() => services.resources.setArchived(2, {}), hasCode('validation'));
  assert.throws(() => services.resources.setArchived(999, { archived: true }), hasCode('notFound'));
});

void test('архив: нельзя бронировать, старые брони сохраняются и отменяются', () => {
  const existing = services.bookings.create(input, now);
  services.resources.setArchived(1, { archived: true });
  const next = { ...input, start: start + 5 * 3600000, end: start + 6 * 3600000 };
  assert.throws(() => services.bookings.create(next, now), hasCode('conflict'));
  assert.throws(
    () => services.bookings.createSeries({ ...next, count: 2 }, now),
    hasCode('conflict'),
  );
  assert.throws(
    () => services.bookings.create({ ...next, start: start + 1 }, now),
    hasCode('validation'),
  );
  assert.throws(
    () => services.bookings.create({ ...next, resourceId: 999 }, now),
    hasCode('notFound'),
  );
  const from = String(start - 1);
  const to = String(start + WEEK);
  assert.equal(services.bookings.list({ from, to, resourceId: '1' }).length, 1);
  services.bookings.cancel(existing.id, now);
  services.resources.setArchived(1, { archived: false });
  assert.ok(services.bookings.create(next, now));
});

void test('миграция добавляет колонку archived в старую базу', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  const path = join(dir, 'old.sqlite');
  try {
    const old = openDatabase(path);
    old.exec('ALTER TABLE resources DROP COLUMN archived');
    old.close();
    const migrated = openDatabase(path);
    assert.equal(createServices(migrated).resources.list().length, 4);
    migrated.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('миграция добавляет колонку note в старую базу, брони сохраняются, повторный запуск безопасен', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  const path = join(dir, 'old.sqlite');
  try {
    const old = openDatabase(path);
    const createdAt = Date.now();
    const firstStart = Math.ceil((createdAt + 86400000) / SLOT) * SLOT;
    old.exec('ALTER TABLE bookings DROP COLUMN note');
    old
      .prepare(
        'INSERT INTO bookings (resourceId, title, organizer, start, end, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
      )
      .run(1, 'Старая встреча', 'Анна', firstStart, firstStart + 3600000, createdAt);
    old.close();
    const migrated = openDatabase(path);
    migrated.close();
    const again = openDatabase(path);
    const list = createServices(again).bookings.list({
      from: String(firstStart),
      to: String(firstStart + 3600000),
    });
    assert.equal(list.length, 1);
    assert.equal(list[0].title, 'Старая встреча');
    assert.equal(list[0].note, '');
    again.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

void test('репозиторий: заметка сохраняется, CHECK пропускает 200 и отвергает 201 символ (свежая и мигрированная БД)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mesto-'));
  try {
    const migratedPath = join(dir, 'migrated.sqlite');
    const old = openDatabase(migratedPath);
    old.exec('ALTER TABLE bookings DROP COLUMN note');
    old.close();
    for (const db of [openDatabase(':memory:'), openDatabase(migratedPath)]) {
      const repo = createSqliteBookingRepository(db);
      const base = { resourceId: 1, title: 'Т', organizer: 'О', createdAt: 1 };
      const slot = (n: number) => ({ start: (n + 1) * 4 * SLOT, end: (n + 1) * 4 * SLOT + SLOT });
      assert.equal(repo.create({ ...base, ...slot(0), note: 'а'.repeat(200) }).note.length, 200);
      assert.deepEqual(
        repo
          .createMany([
            { ...base, ...slot(1), note: 'один' },
            { ...base, ...slot(2), note: 'два' },
          ])
          .map((booking) => booking.note),
        ['один', 'два'],
      );
      assert.throws(
        () => repo.create({ ...base, ...slot(3), note: 'а'.repeat(201) }),
        (error: unknown) => error instanceof Error && !(error instanceof RepositoryConflictError),
      );
      db.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const withNote = (note: unknown) => ({ ...input, note });
// Каждая заметка — в своём слоте, чтобы бронирования внутри одного теста не пересекались.
const createdNote = (note: unknown) => {
  const offset = slotIndex++ * 2 * 3600000;
  return services.bookings.create(
    { ...withNote(note), start: start + offset, end: start + offset + 3600000 },
    now,
  ).note;
};

void test('заметка: отсутствует, пустая и из пробелов — пустая строка', () => {
  assert.equal(createdNote(undefined), '');
  assert.equal(createdNote(''), '');
  assert.equal(createdNote('   '), '');
});

void test('заметка: пробелы по краям обрезаются, длина считается после обрезки', () => {
  assert.equal(createdNote('  текст  '), 'текст');
  assert.equal(createdNote(` ${'а'.repeat(200)} `).length, 200);
  assert.equal(createdNote('а'.repeat(200)).length, 200);
});

void test('заметка: больше 200 символов — 400, ничего не создаётся', () => {
  const message = 'Заметка: не более 200 символов.';
  for (const note of ['а'.repeat(201), Array.from({ length: 100 }, (_, i) => i)]) {
    assert.throws(
      () => services.bookings.create(withNote(note), now),
      (error: unknown) =>
        hasCode('validation')(error) && error instanceof Error && error.message === message,
    );
  }
  assert.equal(bookingCount(), 0);
});

void test('заметка: не-строки приводятся к тексту', () => {
  assert.equal(createdNote(12345), '12345');
  assert.equal(createdNote(null), 'null');
  assert.equal(createdNote(true), 'true');
  assert.equal(createdNote({ a: 1 }), '{"a":1}');
  assert.equal(createdNote([1, 2]), '[1,2]');
  assert.equal(createdNote('undefined'), 'undefined');
});

void test('заметка: управляющие символы удаляются, переводы строк нормализуются', () => {
  assert.equal(createdNote('а\u0000б\r\nв'), 'аб\nв');
  assert.equal(createdNote('а\rб\nв\tг\u0007'), 'а\nб\nв\tг');
  // Удаление управляющих символов происходит до проверки длины.
  assert.equal(createdNote(`${'а'.repeat(200)}\u0000\u0000`).length, 200);
});

void test('заметка: HTML и SQL сохраняются как обычный текст', () => {
  const html = '<img src=x onerror=alert(1)>';
  const sql = "'); DROP TABLE bookings; --";
  assert.equal(createdNote(html), html);
  assert.equal(
    services.bookings.create(
      { ...withNote(sql), start: start + 7200000, end: start + 10800000 },
      now,
    ).note,
    sql,
  );
  assert.equal(bookingCount(), 2);
});

void test('заметка: серия копирует её во все встречи, ошибка не создаёт ни одной', () => {
  const series = services.bookings.createSeries({ ...seriesInput, note: ' Планёрка ' }, now);
  assert.deepEqual(
    series.map((booking) => booking.note),
    ['Планёрка', 'Планёрка', 'Планёрка'],
  );
  assert.throws(
    () =>
      services.bookings.createSeries(
        {
          ...seriesInput,
          start: start + 30 * 86400000,
          end: start + 30 * 86400000 + 3600000,
          note: 'а'.repeat(201),
        },
        now,
      ),
    hasCode('validation'),
  );
  assert.equal(bookingCount(), 3);
});

void test('заметка: отмена удаляет бронь вместе с текстом заметки', () => {
  const booking = services.bookings.create(withNote('секрет'), now);
  services.bookings.cancel(booking.id, now);
  assert.equal(bookingCount(), 0);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE note = 'секрет'").get()?.count,
    0,
  );
});

void test('HTTP API: заметка в ответах, JSON-тип, ошибка 400 и лимит тела 413', async () => {
  const server = createApp(services).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/api`;
  const from = Math.ceil((Date.now() + 86400000) / SLOT) * SLOT;
  const post = (path: string, body: string) =>
    fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  const payload = (note?: unknown, offset = 0) =>
    JSON.stringify({ ...input, start: from + offset, end: from + offset + 3600000, note });
  try {
    const created = await post('/bookings', payload('  Нужен проектор  '));
    assert.equal(created.status, 201);
    assert.equal(((await created.json()) as Booking).note, 'Нужен проектор');
    const listed = await fetch(`${url}/bookings?from=${from}&to=${from + 86400000}`);
    assert.match(listed.headers.get('content-type') ?? '', /^application\/json/);
    assert.equal(((await listed.json()) as Booking[])[0].note, 'Нужен проектор');

    const withoutNote = await post(
      '/bookings',
      JSON.stringify({ ...input, start: from + 7200000, end: from + 10800000 }),
    );
    assert.equal(withoutNote.status, 201);
    assert.equal(((await withoutNote.json()) as Booking).note, '');

    const tooLong = await post(
      '/bookings',
      payload(
        Array.from({ length: 100 }, (_, i) => i),
        8 * 3600000,
      ),
    );
    assert.equal(tooLong.status, 400);
    assert.deepEqual(await tooLong.json(), { error: 'Заметка: не более 200 символов.' });
    const nul = await post('/bookings', payload('а\u0000б', 4 * 3600000));
    assert.equal(nul.status, 201);
    assert.equal(((await nul.json()) as Booking).note, 'аб');

    const series = await post(
      '/bookings/series',
      JSON.stringify({
        ...input,
        start: from + 14 * 86400000,
        end: from + 14 * 86400000 + 3600000,
        count: 3,
        note: 'Планёрка',
      }),
    );
    assert.equal(series.status, 201);
    assert.deepEqual(
      ((await series.json()) as Booking[]).map((booking) => booking.note),
      ['Планёрка', 'Планёрка', 'Планёрка'],
    );
    const count = bookingCount();
    const rejected = await post(
      '/bookings/series',
      payload('а'.repeat(201)).replace('}', ',"count":3}'),
    );
    assert.equal(rejected.status, 400);
    assert.equal(bookingCount(), count);

    assert.equal(
      (await post('/bookings', JSON.stringify({ note: 'а'.repeat(20000) }))).status,
      413,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
