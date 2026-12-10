import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { createServices } from '../container.ts';
import type { Services } from '../container.ts';
import { openDatabase } from '../database/connection.ts';
import type { ErrorCode } from '../errors.ts';
import { AppError, RepositoryConflictError } from '../errors.ts';
import type { BookingRepository, ResourceRepository } from '../services/repositories.ts';
import { createBookingService } from '../services/booking-service.ts';
import { MAX_SERIES, MIN_SERIES, SLOT, WEEK } from '../../shared/types.ts';

// Характеризационные тесты booking-service.ts: фиксируют текущее поведение (коды, тексты,
// порядок проверок) как страховку перед рефакторингом. Ресурсный сервис не покрывается.

const now = Date.UTC(2030, 0, 1);
const start = now + 10 * 3600000;
const HOUR = 3600000;
const DAY = 86400000;
const valid = {
  resourceId: 1,
  title: 'Планирование',
  organizer: 'Анна',
  start,
  end: start + HOUR,
};

let db: DatabaseSync;
let services: Services;
beforeEach(() => {
  db = openDatabase(':memory:');
  services = createServices(db);
});
afterEach(() => db.close());

const fails = (code: ErrorCode, message?: string | RegExp) => (error: unknown) => {
  assert.ok(error instanceof AppError, 'ожидается AppError');
  assert.equal(error.code, code);
  if (typeof message === 'string') assert.equal(error.message, message);
  if (message instanceof RegExp) assert.match(error.message, message);
  return true;
};
const rowCount = () => db.prepare('SELECT COUNT(*) AS count FROM bookings').get()?.count;

// Сервис с подменённым репозиторием броней и «живым» ресурсом — для проверки перевода ошибок.
const withBookingRepo = (repo: Partial<BookingRepository>) =>
  createBookingService(
    repo as BookingRepository,
    {
      findById: () => ({ id: 1, archived: false }),
    } as unknown as Pick<ResourceRepository, 'findById'>,
  );

const TIMESTAMP_MESSAGE = 'Передайте корректные начало и конец в миллисекундах Unix.';
const LIST_MESSAGE = 'Укажите from и to в миллисекундах Unix: интервал до 32 дней.';
const ID_MESSAGE = 'Некорректный идентификатор ресурса или бронирования.';
const COUNT_MESSAGE = `Количество встреч в серии — от ${MIN_SERIES} до ${MAX_SERIES}.`;
const BUSY_MESSAGE = 'Это время уже занято. Выберите другой интервал или ресурс.';
const DURATION_MESSAGE = 'Длительность бронирования — от 15 минут до 12 часов.';

void test('create: конфликт репозитория становится conflict с текстом про занятое время', () => {
  services.bookings.create(valid, now);
  assert.throws(() => services.bookings.create(valid, now), fails('conflict', BUSY_MESSAGE));
  assert.equal(rowCount(), 1);
});

void test('create: RepositoryConflictError без index тоже даёт conflict', () => {
  const service = withBookingRepo({
    create() {
      throw new RepositoryConflictError('booking_overlap');
    },
  });
  assert.throws(() => service.create(valid, now), fails('conflict', BUSY_MESSAGE));
});

void test('create: не конфликтная ошибка репозитория пробрасывается как есть', () => {
  const boom = new Error('boom');
  const service = withBookingRepo({
    create() {
      throw boom;
    },
  });
  assert.throws(
    () => service.create(valid, now),
    (error) => error === boom,
  );
});

void test('createSeries: конфликт называет номер встречи, серия откатывается целиком', () => {
  services.bookings.create({ ...valid, start: start + WEEK, end: start + WEEK + HOUR }, now);
  assert.throws(
    () => services.bookings.createSeries({ ...valid, count: 3 }, now),
    fails(
      'conflict',
      'Встреча 2 из 3 пересекается с существующим бронированием. Серия не создана.',
    ),
  );
  assert.equal(rowCount(), 1);
});

void test('createSeries: конфликт первой встречи — «Встреча 1 из N»', () => {
  services.bookings.create(valid, now);
  assert.throws(
    () => services.bookings.createSeries({ ...valid, count: 2 }, now),
    fails('conflict', /^Встреча 1 из 2 /),
  );
});

void test('createSeries: конфликт без index в ошибке считается встречей 1', () => {
  const service = withBookingRepo({
    createMany() {
      throw new RepositoryConflictError('booking_overlap');
    },
  });
  assert.throws(
    () => service.createSeries({ ...valid, count: 4 }, now),
    fails('conflict', /^Встреча 1 из 4 /),
  );
});

void test('createSeries: не конфликтная ошибка репозитория пробрасывается как есть', () => {
  const boom = new Error('boom');
  const service = withBookingRepo({
    createMany() {
      throw boom;
    },
  });
  assert.throws(
    () => service.createSeries({ ...valid, count: 2 }, now),
    (error) => error === boom,
  );
});

void test('createSeries: без конфликтов создаёт count встреч с шагом в неделю и общей заметкой', () => {
  const created = services.bookings.createSeries({ ...valid, note: 'Заметка', count: 3 }, now);
  assert.equal(created.length, 3);
  created.forEach((booking, i) => {
    assert.equal(booking.start, start + i * WEEK);
    assert.equal(booking.end, start + HOUR + i * WEEK);
    assert.equal(booking.note, 'Заметка');
    assert.equal(booking.createdAt, now);
  });
});

void test('createSeries: count — границы MIN_SERIES/MAX_SERIES и невалидные значения', () => {
  for (const count of [MIN_SERIES, MAX_SERIES]) {
    assert.equal(services.bookings.createSeries({ ...valid, count }, now).length, count);
    db.exec('DELETE FROM bookings');
  }
  const bad: unknown[] = [
    MIN_SERIES - 1,
    MAX_SERIES + 1,
    0,
    -3,
    2.5,
    NaN,
    Infinity,
    '3',
    null,
    undefined,
    [3],
  ];
  for (const count of bad) {
    assert.throws(
      () => services.bookings.createSeries({ ...valid, count }, now),
      fails('validation', COUNT_MESSAGE),
      `count=${String(count)}`,
    );
  }
  assert.equal(rowCount(), 0);
});

void test('createSeries: поля встречи проверяются раньше count, count — раньше ресурса', () => {
  assert.throws(
    () => services.bookings.createSeries({ ...valid, title: ' ', count: 99 }, now),
    fails('validation', /Название встречи/),
  );
  assert.throws(
    () => services.bookings.createSeries({ ...valid, resourceId: 999, count: 99 }, now),
    fails('validation', COUNT_MESSAGE),
  );
  assert.throws(
    () => services.bookings.createSeries({ ...valid, resourceId: 999, count: 2 }, now),
    fails('notFound', 'Ресурс не найден.'),
  );
});

void test('createSeries: тело не объект', () => {
  assert.throws(
    () => services.bookings.createSeries(null, now),
    fails('validation', 'Ожидается JSON-объект.'),
  );
});

void test('create: start/end — не число, дробное, небезопасное, NaN/Infinity, невалидная Date', () => {
  const bad: unknown[] = [
    '2030-01-01',
    null,
    undefined,
    NaN,
    Infinity,
    start + 0.5,
    2 ** 53,
    8.64e15 + SLOT, // за пределами диапазона Date
  ];
  for (const value of bad) {
    assert.throws(
      () => services.bookings.create({ ...valid, start: value }, now),
      fails('validation', TIMESTAMP_MESSAGE),
      `start=${String(value)}`,
    );
    assert.throws(
      () => services.bookings.create({ ...valid, end: value }, now),
      fails('validation', TIMESTAMP_MESSAGE),
      `end=${String(value)}`,
    );
  }
});

void test('create: порядок проверок времени — формат, шаг, длительность, прошлое', () => {
  assert.throws(
    () => services.bookings.create({ ...valid, start: 'x', end: start + 1 }, now),
    fails('validation', TIMESTAMP_MESSAGE),
  );
  assert.throws(
    () => services.bookings.create({ ...valid, start: start + 1, end: start }, now),
    fails('validation', 'Выберите время с шагом 15 минут.'),
  );
  assert.throws(
    () => services.bookings.create({ ...valid, start: now - HOUR, end: now - 2 * HOUR }, now),
    fails('validation', DURATION_MESSAGE),
  );
  assert.throws(
    () => services.bookings.create({ ...valid, start: now - HOUR, end: now }, now),
    fails('validation', 'Нельзя забронировать время в прошлом.'),
  );
});

void test('create: границы шага, длительности и момента старта', () => {
  services.bookings.create({ ...valid, end: start + SLOT }, now); // 15 минут
  services.bookings.create({ ...valid, resourceId: 2, end: start + 12 * HOUR }, now); // 12 часов
  services.bookings.create({ ...valid, resourceId: 3, start: now, end: now + SLOT }, now); // старт = now
  const rejected: Array<[Record<string, unknown>, string]> = [
    [{ end: start + 12 * HOUR + SLOT }, DURATION_MESSAGE],
    [{ end: start }, DURATION_MESSAGE],
    [{ end: start + SLOT + 1 }, 'Выберите время с шагом 15 минут.'],
    [{ start: start + 1 }, 'Выберите время с шагом 15 минут.'],
    [{ start: now - SLOT, end: now }, 'Нельзя забронировать время в прошлом.'],
  ];
  for (const [patch, message] of rejected) {
    assert.throws(
      () => services.bookings.create({ ...valid, resourceId: 4, ...patch }, now),
      fails('validation', message),
      JSON.stringify(patch),
    );
  }
});

void test('create: порядок полей — id, название, организатор, заметка, время', () => {
  const allBad = {
    resourceId: 0,
    title: ' ',
    organizer: ' ',
    note: 'x'.repeat(201),
    start: 'x',
    end: 'x',
  };
  assert.throws(() => services.bookings.create(allBad, now), fails('validation', ID_MESSAGE));
  const steps: Array<[Record<string, unknown>, string | RegExp]> = [
    [{ resourceId: 1 }, /Название встречи/],
    [{ resourceId: 1, title: 'a' }, /Организатор/],
    [{ resourceId: 1, title: 'a', organizer: 'b' }, /Заметка/],
    [{ resourceId: 1, title: 'a', organizer: 'b', note: '' }, TIMESTAMP_MESSAGE],
  ];
  for (const [patch, message] of steps) {
    assert.throws(
      () => services.bookings.create({ ...allBad, ...patch }, now),
      fails('validation', message),
    );
  }
});

void test('create: тело не объект и неверный id', () => {
  for (const body of [null, undefined, 'x', 42, [valid]]) {
    assert.throws(
      () => services.bookings.create(body, now),
      fails('validation', 'Ожидается JSON-объект.'),
    );
  }
  for (const resourceId of ['1', 1.5, -1, 0, NaN, 2 ** 53, null, undefined]) {
    assert.throws(
      () => services.bookings.create({ ...valid, resourceId }, now),
      fails('validation', ID_MESSAGE),
      `resourceId=${String(resourceId)}`,
    );
  }
});

void test('create: ошибки полей выигрывают у ресурса; нет ресурса — notFound; архивный — conflict', () => {
  assert.throws(
    () => services.bookings.create({ ...valid, resourceId: 999, title: '' }, now),
    fails('validation'),
  );
  assert.throws(
    () => services.bookings.create({ ...valid, resourceId: 999 }, now),
    fails('notFound', 'Ресурс не найден.'),
  );
  db.exec('UPDATE resources SET archived = 1 WHERE id = 1');
  assert.throws(
    () => services.bookings.create(valid, now),
    fails('conflict', 'Ресурс в архиве. Новые бронирования недоступны.'),
  );
  assert.throws(() => services.bookings.create({ ...valid, title: '' }, now), fails('validation'));
});

void test('create: успех — обрезает пробелы, возвращает createdAt и note по умолчанию', () => {
  const booking = services.bookings.create(
    { ...valid, title: ' Планирование ', organizer: ' Анна ' },
    now,
  );
  assert.equal(booking.title, 'Планирование');
  assert.equal(booking.organizer, 'Анна');
  assert.equal(booking.note, '');
  assert.equal(booking.createdAt, now);
  assert.equal(rowCount(), 1);
});

void test('list: from/to — пустые, пробельные, нечисла, порядок и ширина интервала', () => {
  assert.deepEqual(services.bookings.list({ from: String(start), to: String(start + DAY) }), []);
  services.bookings.list({ from: String(start), to: String(start + 32 * DAY) }); // ровно 32 дня
  const bad: Array<{ from?: unknown; to?: unknown }> = [
    {},
    { from: String(start) },
    { to: String(start + DAY) },
    { from: '', to: String(start + DAY) },
    { from: '   ', to: String(start + DAY) },
    { from: String(start), to: '   ' },
    { from: 'abc', to: String(start + DAY) },
    { from: String(start), to: 'abc' },
    { from: String(start + 0.5), to: String(start + DAY) },
    { from: String(2 ** 53), to: String(2 ** 53 + 2) },
    { from: String(start), to: String(start) }, // end <= start
    { from: String(start + DAY), to: String(start) },
    { from: String(start), to: String(start + 32 * DAY + 1) }, // шире 32 дней
    { from: start, to: start + DAY }, // числа вместо строк
    { from: [String(start)], to: String(start + DAY) },
  ];
  for (const query of bad) {
    assert.throws(
      () => services.bookings.list(query),
      fails('validation', LIST_MESSAGE),
      JSON.stringify(query),
    );
  }
});

void test('list: строка → Number допускает пробелы, hex и экспоненту (текущее поведение)', () => {
  assert.deepEqual(
    services.bookings.list({ from: ` ${String(start)} `, to: String(start + DAY) }),
    [],
  );
  assert.deepEqual(services.bookings.list({ from: '0x10', to: '1e3' }), []);
  assert.deepEqual(services.bookings.list({ from: '0', to: '1000' }), []);
});

void test('list: фильтр resourceId и пересечение интервала', () => {
  services.bookings.create(valid, now);
  services.bookings.create({ ...valid, resourceId: 2 }, now);
  const query = { from: String(start - HOUR), to: String(start + 2 * HOUR) };
  assert.equal(services.bookings.list(query).length, 2);
  assert.equal(services.bookings.list({ ...query, resourceId: '1' }).length, 1);
  assert.equal(services.bookings.list({ ...query, resourceId: '999' }).length, 0);
  // Бронь, начавшаяся раньше from, но пересекающая интервал, попадает в выдачу.
  assert.equal(
    services.bookings.list({ from: String(start + HOUR / 2), to: String(start + 2 * HOUR) }).length,
    2,
  );
  // Граница полуоткрытая: бронь [start, end) не пересекает [end, …).
  assert.equal(
    services.bookings.list({ from: String(start + HOUR), to: String(start + 2 * HOUR) }).length,
    0,
  );
});

void test('list: невалидный resourceId даёт сообщение про идентификатор', () => {
  const base = { from: String(start), to: String(start + DAY) };
  for (const resourceId of ['abc', '', '  ', '0', '-1', '1.5', 1, null, ['1']]) {
    assert.throws(
      () => services.bookings.list({ ...base, resourceId }),
      fails('validation', ID_MESSAGE),
      `resourceId=${JSON.stringify(resourceId)}`,
    );
  }
  // undefined — фильтра нет.
  assert.deepEqual(services.bookings.list({ ...base, resourceId: undefined }), []);
});

void test('list: ошибка интервала раньше ошибки resourceId', () => {
  assert.throws(
    () => services.bookings.list({ from: 'x', to: 'y', resourceId: 'z' }),
    fails('validation', LIST_MESSAGE),
  );
});

void test('cancel: неверный id, не найдено, завершённая и ещё идущая встреча', () => {
  for (const id of ['1', 0, -1, 1.5, NaN, null, undefined]) {
    assert.throws(() => services.bookings.cancel(id, now), fails('validation', ID_MESSAGE));
  }
  assert.throws(
    () => services.bookings.cancel(999, now),
    fails('notFound', 'Бронирование не найдено.'),
  );
  const booking = services.bookings.create(valid, now);
  assert.throws(
    () => services.bookings.cancel(booking.id, booking.end),
    fails('validation', 'Завершённую встречу нельзя отменить.'),
  );
  assert.equal(rowCount(), 1);
  services.bookings.cancel(booking.id, booking.end - 1);
  assert.equal(rowCount(), 0);
});
