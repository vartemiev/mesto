import { test } from 'node:test';
import assert from 'node:assert/strict';
import process from 'node:process';
import { SLOT, WEEK } from '../../shared/types.ts';
import {
  dateKey,
  dateLabel,
  dayBounds,
  duration,
  inputTime,
  nextSlot,
  seriesDates,
  seriesLabel,
  shiftDay,
  time,
} from '../lib/date.ts';

const HOUR = 3600000;
const MINUTE = 60000;

// Node re-reads process.env.TZ, so every case fixes the timezone its expectations depend on.
// Europe/Moscow has a constant offset; Europe/Berlin gives 23- and 25-hour days in 2026.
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

void test('dateKey берёт локальную дату, а не UTC', () => {
  withTimezone('Europe/Moscow', () => {
    assert.equal(dateKey(new Date('2026-01-05T00:00')), '2026-01-05');
    assert.equal(dateKey(new Date('2026-01-05T23:59').getTime()), '2026-01-05');
    // 22:00 UTC — это уже следующий день по московскому времени.
    assert.equal(dateKey(Date.UTC(2026, 0, 5, 22, 0)), '2026-01-06');
  });
});

void test('dayBounds начинает сутки с локальной полуночи', () => {
  withTimezone('Europe/Moscow', () => {
    const [from, to] = dayBounds('2026-06-15');
    assert.equal(new Date(from).getHours(), 0);
    assert.equal(dateKey(from), '2026-06-15');
    assert.equal(to - from, 24 * HOUR);
    assert.equal(to, dayBounds('2026-06-16')[0]);
  });
});

void test('dayBounds сохраняет 23 и 25 часов в дни перехода на летнее время', () => {
  withTimezone('Europe/Berlin', () => {
    const spring = dayBounds('2026-03-29');
    assert.equal(spring[1] - spring[0], 23 * HOUR);
    assert.equal(spring[1], dayBounds('2026-03-30')[0]);

    const autumn = dayBounds('2026-10-25');
    assert.equal(autumn[1] - autumn[0], 25 * HOUR);
    assert.equal(autumn[1], dayBounds('2026-10-26')[0]);
  });
});

void test('shiftDay переходит через DST, границу месяца и года', () => {
  withTimezone('Europe/Berlin', () => {
    assert.equal(shiftDay('2026-03-28', 1), '2026-03-29');
    assert.equal(shiftDay('2026-03-29', 1), '2026-03-30');
    assert.equal(shiftDay('2026-10-25', 1), '2026-10-26');
    assert.equal(shiftDay('2026-10-25', -1), '2026-10-24');
  });
  withTimezone('Europe/Moscow', () => {
    assert.equal(shiftDay('2026-01-31', 1), '2026-02-01');
    assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
    assert.equal(shiftDay('2026-01-01', -1), '2025-12-31');
    assert.equal(shiftDay('2026-03-10', 0), '2026-03-10');
  });
});

void test('inputTime даёт значение для datetime-local и совпадает с границей дня', () => {
  withTimezone('Europe/Moscow', () => {
    const [from] = dayBounds('2026-02-03');
    assert.equal(inputTime(from), '2026-02-03T00:00');
    assert.equal(inputTime(from + 9 * HOUR + 5 * MINUTE), '2026-02-03T09:05');
    assert.equal(inputTime(from + 24 * HOUR - SLOT), '2026-02-03T23:45');
  });
});

void test('time и dateLabel форматируют по-русски', () => {
  withTimezone('Europe/Moscow', () => {
    const [from] = dayBounds('2026-02-03');
    assert.equal(time(from), '00:00');
    assert.equal(time(from + 14 * HOUR + 30 * MINUTE), '14:30');
    assert.equal(dateLabel('2026-02-03'), '3 февраля 2026 г.');
  });
  withTimezone('Europe/Berlin', () => {
    // Полдень внутри dateLabel защищает подпись от сдвига часов.
    assert.equal(dateLabel('2026-03-29'), '29 марта 2026 г.');
    assert.equal(dateLabel('2026-10-25'), '25 октября 2026 г.');
  });
});

void test('duration переводит интервал в часы и минуты', () => {
  assert.equal(duration(0, SLOT), '15 мин');
  assert.equal(duration(0, HOUR), '1 ч');
  assert.equal(duration(0, HOUR + 30 * MINUTE), '1 ч 30 мин');
  assert.equal(duration(0, 12 * HOUR), '12 ч');
  assert.equal(duration(0, 0), '');
});

void test('seriesDates сдвигает каждую встречу ровно на неделю', () => {
  const start = Date.UTC(2026, 1, 3, 7, 0);
  const items = seriesDates(start, start + HOUR, 4);
  assert.equal(items.length, 4);
  items.forEach((item, index) => {
    assert.equal(item.start, start + index * WEEK);
    assert.equal(item.end - item.start, HOUR);
  });
  assert.deepEqual(seriesDates(start, start + HOUR, 1), [{ start, end: start + HOUR }]);
});

void test('seriesLabel собирает даты в одну строку при одинаковом времени', () => {
  withTimezone('Europe/Moscow', () => {
    const start = dayBounds('2026-02-03')[0] + 10 * HOUR;
    const label = seriesLabel(seriesDates(start, start + HOUR, 3));
    assert.equal(label, 'вт, 3 февр, вт, 10 февр, вт, 17 февр — 10:00–11:00');
  });
});

void test('seriesLabel показывает сдвиг часов при переходе на зимнее время', () => {
  withTimezone('Europe/Berlin', () => {
    const start = dayBounds('2026-10-22')[0] + 10 * HOUR;
    const label = seriesLabel(seriesDates(start, start + HOUR, 2));
    // Серия пересекает 25 октября: вторая встреча сдвигается на час назад.
    assert.equal(label, 'чт, 22 окт 10:00–11:00, чт, 29 окт 09:00–10:00');
  });
});

void test('nextSlot выравнивает по шагу и указывает в будущее', () => {
  const value = nextSlot();
  assert.equal(value % SLOT, 0);
  assert.ok(value > Date.now());
  assert.ok(value - Date.now() <= SLOT + 1000);
});
