import { test } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { SLOT } from '../../shared/types.ts';
import { dayBounds } from '../lib/date.ts';
import { freeSlots } from '../lib/free-slots.ts';

const HOUR = 3600000;
const MINUTE = 60000;

function withTimezone<T>(timeZone: string, body: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = timeZone;
  try {
    return body();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

// Europe/Moscow: постоянное смещение, сутки всегда 24 часа. «now» берём заведомо до дня.
const DAY = '2026-06-15';
const [FROM, TO] = withTimezone('Europe/Moscow', () => dayBounds(DAY));
const BOUNDS: [number, number] = [FROM, TO];
const LONG_AGO = FROM - 10 * 24 * HOUR;
const at = (hours: number, minutes = 0) => FROM + hours * HOUR + minutes * MINUTE;
const slot = (start: number, end: number) => ({ start, end });

void test('freeSlots: без броней весь день свободен', () => {
  assert.deepEqual(freeSlots([], BOUNDS, LONG_AGO), [slot(FROM, TO)]);
});

void test('freeSlots: бронь посреди дня делит день на два окна', () => {
  assert.deepEqual(freeSlots([slot(at(10), at(11))], BOUNDS, LONG_AGO), [
    slot(FROM, at(10)),
    slot(at(11), TO),
  ]);
});

void test('freeSlots: брони в любом порядке дают отсортированный результат', () => {
  const bookings = [slot(at(15), at(16)), slot(at(9), at(10)), slot(at(12), at(13))];
  assert.deepEqual(freeSlots(bookings, BOUNDS, LONG_AGO), [
    slot(FROM, at(9)),
    slot(at(10), at(12)),
    slot(at(13), at(15)),
    slot(at(16), TO),
  ]);
});

void test('freeSlots: входной массив не изменяется', () => {
  const bookings = [slot(at(15), at(16)), slot(at(9), at(10))];
  const copy = structuredClone(bookings);
  freeSlots(bookings, BOUNDS, LONG_AGO);
  assert.deepEqual(bookings, copy);
});

void test('freeSlots: вплотную стоящие брони не оставляют окна между собой (полуинтервалы)', () => {
  const result = freeSlots([slot(at(10), at(11)), slot(at(11), at(12))], BOUNDS, LONG_AGO);
  assert.deepEqual(result, [slot(FROM, at(10)), slot(at(12), TO)]);
});

void test('freeSlots: пересекающиеся и вложенные брони сливаются', () => {
  const bookings = [slot(at(10), at(12)), slot(at(11), at(13)), slot(at(10, 30), at(11, 30))];
  assert.deepEqual(freeSlots(bookings, BOUNDS, LONG_AGO), [slot(FROM, at(10)), slot(at(13), TO)]);
});

void test('freeSlots: бронь на весь день не оставляет окон', () => {
  assert.deepEqual(freeSlots([slot(FROM, TO)], BOUNDS, LONG_AGO), []);
  assert.deepEqual(freeSlots([slot(FROM, at(12)), slot(at(12), TO)], BOUNDS, LONG_AGO), []);
});

void test('freeSlots: бронь, начавшаяся вчера, съедает только утро', () => {
  assert.deepEqual(freeSlots([slot(FROM - 3 * HOUR, at(9))], BOUNDS, LONG_AGO), [slot(at(9), TO)]);
});

void test('freeSlots: бронь, заканчивающаяся завтра, съедает только вечер', () => {
  assert.deepEqual(freeSlots([slot(at(20), TO + 5 * HOUR)], BOUNDS, LONG_AGO), [
    slot(FROM, at(20)),
  ]);
});

void test('freeSlots: бронь, охватывающая сутки целиком, не оставляет окон', () => {
  assert.deepEqual(freeSlots([slot(FROM - HOUR, TO + HOUR)], BOUNDS, LONG_AGO), []);
});

void test('freeSlots: брони вне суток не влияют на результат', () => {
  const outside = [
    slot(FROM - 5 * HOUR, FROM),
    slot(TO, TO + 2 * HOUR),
    slot(TO + HOUR, TO + 2 * HOUR),
  ];
  assert.deepEqual(freeSlots(outside, BOUNDS, LONG_AGO), [slot(FROM, TO)]);
});

void test('freeSlots: now внутри свободного окна укорачивает его до хвоста', () => {
  assert.deepEqual(freeSlots([slot(at(10), at(11))], BOUNDS, at(8)), [
    slot(at(8), at(10)),
    slot(at(11), TO),
  ]);
});

void test('freeSlots: now внутри брони отбрасывает всё до конца брони', () => {
  assert.deepEqual(freeSlots([slot(at(10), at(12))], BOUNDS, at(11)), [slot(at(12), TO)]);
});

void test('freeSlots: now ровно на границе окна и брони', () => {
  const bookings = [slot(at(10), at(11))];
  // now == начало брони: окно до неё пусто, остаётся окно после.
  assert.deepEqual(freeSlots(bookings, BOUNDS, at(10)), [slot(at(11), TO)]);
  // now == конец брони: окно после неё остаётся целиком.
  assert.deepEqual(freeSlots(bookings, BOUNDS, at(11)), [slot(at(11), TO)]);
});

void test('freeSlots: now до начала суток не отрезает ничего, now в начале суток тоже', () => {
  assert.deepEqual(freeSlots([], BOUNDS, FROM - HOUR), [slot(FROM, TO)]);
  assert.deepEqual(freeSlots([], BOUNDS, FROM), [slot(FROM, TO)]);
});

void test('freeSlots: день целиком в прошлом даёт пустой результат', () => {
  assert.deepEqual(freeSlots([], BOUNDS, TO), []);
  assert.deepEqual(freeSlots([], BOUNDS, TO + 3 * HOUR), []);
  assert.deepEqual(freeSlots([slot(at(10), at(11))], BOUNDS, TO + HOUR), []);
});

void test('freeSlots: хвост после now короче minDuration отбрасывается', () => {
  assert.deepEqual(freeSlots([], BOUNDS, TO - SLOT + MINUTE), []);
  assert.deepEqual(freeSlots([], BOUNDS, TO - SLOT), [slot(TO - SLOT, TO)]);
});

void test('freeSlots: minDuration по умолчанию равен SLOT — граница окна', () => {
  const exact = [slot(at(10), at(11)), slot(at(11) + SLOT, TO)];
  assert.deepEqual(freeSlots(exact, BOUNDS, LONG_AGO), [
    slot(FROM, at(10)),
    slot(at(11), at(11) + SLOT),
  ]);
  const tooShort = [slot(at(10), at(11)), slot(at(11) + SLOT - 1, TO)];
  assert.deepEqual(freeSlots(tooShort, BOUNDS, LONG_AGO), [slot(FROM, at(10))]);
});

void test('freeSlots: свой minDuration отфильтровывает короткие окна', () => {
  const bookings = [slot(at(10), at(11)), slot(at(11, 30), at(14)), slot(at(14, 45), at(23))];
  // Окна: [00,10) [11,11:30) [14,14:45) [23,24)
  assert.deepEqual(freeSlots(bookings, BOUNDS, LONG_AGO, HOUR), [
    slot(FROM, at(10)),
    slot(at(23), TO),
  ]);
  assert.deepEqual(freeSlots(bookings, BOUNDS, LONG_AGO, 45 * MINUTE), [
    slot(FROM, at(10)),
    slot(at(14), at(14, 45)),
    slot(at(23), TO),
  ]);
  assert.deepEqual(freeSlots(bookings, BOUNDS, LONG_AGO, 2 * HOUR), [slot(FROM, at(10))]);
});

void test('freeSlots: minDuration больше суток даёт пустой результат', () => {
  assert.deepEqual(freeSlots([], BOUNDS, LONG_AGO, 25 * HOUR), []);
});

void test('freeSlots: окна не пересекаются, отсортированы и лежат внутри bounds', () => {
  const bookings = [
    slot(FROM - HOUR, at(1)),
    slot(at(5), at(6)),
    slot(at(5, 30), at(7)),
    slot(at(22), TO + HOUR),
  ];
  const result = freeSlots(bookings, BOUNDS, at(3), 30 * MINUTE);
  assert.ok(result.length > 0);
  result.forEach((item, index) => {
    assert.ok(item.start >= FROM && item.end <= TO);
    assert.ok(item.end - item.start >= 30 * MINUTE);
    if (index > 0) assert.ok(item.start >= result[index - 1].end);
  });
});

void test('freeSlots: в день перехода на летнее время сутки длятся 23 часа', () => {
  withTimezone('Europe/Berlin', () => {
    const bounds = dayBounds('2026-03-29');
    assert.equal(bounds[1] - bounds[0], 23 * HOUR);
    assert.deepEqual(freeSlots([], bounds, bounds[0] - HOUR), [slot(bounds[0], bounds[1])]);
    const booked = slot(bounds[0] + 10 * HOUR, bounds[0] + 11 * HOUR);
    assert.deepEqual(freeSlots([booked], bounds, bounds[0] - HOUR), [
      slot(bounds[0], booked.start),
      slot(booked.end, bounds[1]),
    ]);
  });
});

void test('freeSlots: в день перехода на зимнее время сутки длятся 25 часов', () => {
  withTimezone('Europe/Berlin', () => {
    const bounds = dayBounds('2026-10-25');
    assert.equal(bounds[1] - bounds[0], 25 * HOUR);
    assert.deepEqual(freeSlots([], bounds, bounds[0] - HOUR), [slot(bounds[0], bounds[1])]);
    // Бронь с предыдущего вечера и на последний час суток.
    const result = freeSlots(
      [slot(bounds[0] - 2 * HOUR, bounds[0] + HOUR), slot(bounds[1] - HOUR, bounds[1] + HOUR)],
      bounds,
      bounds[0] - 3 * HOUR,
    );
    assert.deepEqual(result, [slot(bounds[0] + HOUR, bounds[1] - HOUR)]);
  });
});

void test('freeSlots: невыровненный now округляется вверх до сетки SLOT', () => {
  assert.deepEqual(freeSlots([slot(at(10), at(11))], BOUNDS, at(8, 7)), [
    slot(at(8, 15), at(10)),
    slot(at(11), TO),
  ]);
  // Уже выровненный now не сдвигается.
  assert.deepEqual(freeSlots([], BOUNDS, at(8, 15)), [slot(at(8, 15), TO)]);
  // +1 мс после границы сетки — следующий слот.
  assert.deepEqual(freeSlots([], BOUNDS, at(8) + 1), [slot(at(8, 15), TO)]);
});

void test('freeSlots: окно, в котором после выравнивания не помещается слот, отбрасывается', () => {
  // [8:07, 8:25) = 18 минут, но после выравнивания [8:15, 8:25) = 10 минут < SLOT.
  assert.deepEqual(freeSlots([slot(at(8, 25), at(9))], BOUNDS, at(8, 7)), [slot(at(9), TO)]);
});

void test('freeSlots: now в последнем неполном слоте суток не оставляет окон', () => {
  assert.deepEqual(freeSlots([], BOUNDS, TO - SLOT + 1), []);
});

void test('freeSlots: minDuration 0 или меньше не создаёт пустых окон', () => {
  assert.deepEqual(freeSlots([], BOUNDS, TO, 0), []);
  assert.deepEqual(freeSlots([], BOUNDS, TO, -HOUR), []);
  assert.deepEqual(freeSlots([slot(FROM, TO)], BOUNDS, LONG_AGO, 0), []);
  // Вплотную стоящие брони не рождают окно нулевой длины между собой.
  assert.deepEqual(freeSlots([slot(at(10), at(11)), slot(at(11), at(12))], BOUNDS, LONG_AGO, 0), [
    slot(FROM, at(10)),
    slot(at(12), TO),
  ]);
});

void test('freeSlots: начало окна выравнивается вверх до сетки SLOT и без участия now', () => {
  // Бронь закончилась не на сетке: окно после неё начинается со следующего слота.
  assert.deepEqual(freeSlots([slot(at(10), at(11, 7))], BOUNDS, LONG_AGO), [
    slot(FROM, at(10)),
    slot(at(11, 15), TO),
  ]);
  // Невыровненное начало bounds: +1 мс — уже следующий слот.
  assert.deepEqual(freeSlots([], [FROM + 1, TO], LONG_AGO), [slot(FROM + SLOT, TO)]);
});
