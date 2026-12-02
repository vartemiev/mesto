# План: еженедельный повтор бронирования

## Context

Спецификация [spec-recurring-booking-2026-12.md](/Users/vartemev/AI course/mesto/docs/spec-recurring-booking-2026-12.md): серия из 2–8 еженедельных броней создаётся одним запросом «всё или ничего». Серия — обычные независимые брони: без `seriesId`, схема БД и триггер `prevent_overlap` не меняются. Порядок слоёв сохраняется: routes → controllers → services → repository contracts.

Уже проверено: [connection.ts](server/database/connection.ts) открывает БД с `timeout: 5000` (busy_timeout), поэтому второй `BEGIN IMMEDIATE` из другого соединения будет ждать, а не падать с SQLITE_BUSY — критерий 12 выполним без правок соединения.

## Порядок работ

Сервер снизу вверх (shared → errors → repository → service → controller → route) → тесты → клиент → проверка.

---

## 1. Общие константы и типы — [shared/types.ts](shared/types.ts)

- `MIN_SERIES = 2`, `MAX_SERIES = 8`, `WEEK = 7 * 24 * 60 * 60 * 1000` (ровно 7×24 ч, как требует раздел 4 спеки).
- `SeriesInput = BookingInput & { count: number }` — для клиента; сервер по-прежнему принимает `unknown`.
- Зачем в shared: клиент использует те же границы для поля «Количество» и предпросмотра, значения не расходятся.

## 2. Ошибка конфликта с номером встречи — [errors.ts](server/errors.ts)

- `RepositoryConflictError` получает необязательное поле `index?: number` (0-based номер встречи, на которой сработал триггер). Объявить как поле класса и присвоить в конструкторе — **без** parameter properties (`erasableSyntaxOnly`).
- Одиночное `create` продолжает бросать ошибку без `index`.

## 3. Контракт хранилища — [repositories.ts](server/services/repositories.ts)

- Добавить в `BookingRepository`: `createMany(inputs: Omit<Booking, 'id'>[]): Booking[]`.
- Контракт: атомарность — либо созданы все, либо ни одной; при пересечении бросает `RepositoryConflictError` с `index`; результат отсортирован по `start`.

## 4. SQLite-адаптер — [sqlite-booking-repository.ts](server/repositories/sqlite-booking-repository.ts)

- `createMany`:
  1. `db.exec('BEGIN IMMEDIATE')` — берёт write-lock сразу, чтобы параллельная серия через другое соединение ждала (до 5 с) и затем увидела уже закоммиченные брони;
  2. один `prepare` INSERT, цикл `run(...)` по элементам, на каждом шаге запоминаем `lastInsertRowid`;
  3. в `catch`: `ROLLBACK` (обёрнуть в свой try, чтобы не затереть исходную ошибку); если `error.message` содержит `booking_overlap` — бросить `RepositoryConflictError('booking_overlap', { cause })` с `index = i`; иначе пробросить как есть;
  4. `COMMIT`, затем `SELECT * FROM bookings WHERE id IN …` нельзя собирать конкатенацией (lint-правило) — вместо этого в цикле сразу читаем строку через `SELECT * FROM bookings WHERE id = ?` внутри транзакции и копим массив.
- Предварительной проверки чтением нет — единственная защита от пересечений остаётся триггером (требование спеки и CLAUDE.md).
- Выделить общую функцию `isOverlap(error)` и переиспользовать её в `create` и `createMany`.

## 5. Сервис — [booking-service.ts](server/services/booking-service.ts)

- **Рефакторинг**: вынести из `create` разбор и проверку базовых полей (`resourceId`, `title`, `organizer`, `start/end` как числа, кратность `SLOT`, длительность, «не в прошлом») в приватный `parseBooking(input, now)`, возвращающий `{ data, base }`. `create` и `createSeries` используют один код → ошибки серии побайтно совпадают с одиночными (критерий 8, пример «не кратно 15 мин»).
- **`createSeries(input: unknown, now = Date.now())`**, порядок проверок:
  1. `parseBooking` (400 при ошибке базовых полей);
  2. `count`: `Number.isInteger` и `2 ≤ count ≤ 8`, иначе 400 «Количество встреч в серии — от 2 до 8.» (отсутствует/дробное/строка/0/1/9/12);
  3. `resources.findById` → 404 «Ресурс не найден.»;
  4. построить `inputs[i] = { …base, start: start + i*WEEK, end: end + i*WEEK, createdAt: now }`;
  5. `bookings.createMany(inputs)`.
- Проверка «начало в будущем» только для первой встречи — остальные заведомо позже (спека, раздел 4).
- Перехват `RepositoryConflictError`: `AppError('conflict', \`Встреча ${index + 1} из ${count} пересекается с существующим бронированием. Серия не создана.\`)`; если `index` не задан — защитно использовать 1.
- Типы `BookingService` выводятся через `ReturnType`, отдельно ничего не менять.

## 6. Контроллер и маршрут

- [booking-controller.ts](server/controllers/booking-controller.ts): `series` — `res.status(201).json(service.createSeries(req.body))`; вернуть в объекте `{ list, create, series, cancel }`.
- [api.ts](server/routes/api.ts): `router.post('/bookings/series', bookings.series)` — **до** fallback 404 и рядом с `/bookings`. Конфликта с `DELETE /bookings/:id` нет (разные методы и путь).
- Обработчик ошибок [error-handler.ts](server/middleware/error-handler.ts) менять не нужно: 400/404/409 уже маппятся из `AppError`.

## 7. Тесты — [booking.test.ts](server/tests/booking.test.ts)

Всё на `openDatabase(':memory:')` + `createServices`, как сейчас; названия по-русски. Группа «Серия бронирований», сервисный уровень + HTTP:

1. Серия из 3 (критерий 1): длина 3, сортировка, сдвиги `i×WEEK`, остальные поля равны; точные числа из примера спеки (`now = 1796115600000`).
2. Созданные брони возвращаются через `GET /api/bookings` за каждую неделю (2).
3. Отмена второй встречи не трогает первую и третью (3).
4. Касание концами с бронью на неделе 2 допустимо (4).
5. `count = 8`: последняя через 49 дней (5).
6. Обычный `POST /api/bookings` возвращает один объект, не массив (6).
7. Невалидный `count` (отсутствует, 1.5, "3", 1, 9, 12) → 400 с точным текстом; в БД пусто (7).
8. Базовые ошибки идентичны одиночным (не кратно 15 мин, прошлое, пустое название) (8).
9. Несуществующий `resourceId` → 404 (9).
10. Конфликт на 3-й из 5 → 409 с точным текстом, 1-й и 2-й **не** созданы (10); конфликт на 1-й → «Встреча 1 из N…» (11).
11. Параллельные серии: два соединения к файловой БД (как в существующем тесте на строке 118), `Promise.all` двух HTTP-запросов с пересекающимися неделями → ровно одна `201`, вторая `409`, число броней = `count` победителя (12).
12. Откат: после 409 `SELECT count(*)` по ресурсу не изменилось.

## 8. Клиент

### 8.1 Хелперы дат — [date.ts](client/lib/date.ts)

- `seriesDates(startMs, endMs, count): { start: number; end: number }[]` — чистая функция, шаг `WEEK` (та же логика, что на сервере, чтобы предпросмотр совпадал с реально созданным).
- `seriesLabel(items)` — строка «пн 7 дек, пн 14 дек, пн 21 дек — 10:00–11:00» через `Intl.DateTimeFormat` (`ru-RU`, локальная зона браузера → сдвиг на DST виден до отправки, раздел 4 спеки). Если время после перехода отличается — показывать отдельным пунктом (список вместо одной строки).

### 8.2 Форма — [BookingForm.tsx](client/features/bookings/BookingForm.tsx)

- Состояния: `repeat: boolean`, `count: number` (по умолчанию 4, границы из shared).
- UI: чекбокс/переключатель «Повторять каждую неделю»; при включении — `<input type="number" min=2 max=8 step=1>` «Количество встреч» и под формой блок предпросмотра дат.
- Предпросмотр считается `useMemo` от `startMs/endMs/count/repeat` — без запросов (критерий 13); при невалидном интервале блок скрыт.
- Клиентская валидация (как у сервера): `count` целое 2–8 → сообщение «Количество встреч в серии — от 2 до 8.»; остальные проверки без изменений (держать согласованность, см. CLAUDE.md).
- Отправка: при `repeat` — `api<Booking[]>('/bookings/series', { body: …, count })`, иначе прежний `/bookings`. Результат приводится к `Booking[]`.
- Ошибка (в т.ч. 409): остаётся в `setError(errorMessage(error))`, форма открыта, поля не сбрасываются (критерий 14). Номер встречи в тексте сопоставляется с датой по предпросмотру.
- Запоминание организатора в `localStorage` — без изменений.

### 8.3 Приложение — [App.tsx](client/app/App.tsx)

- `onSaved: (bookings: Booking[]) => void`; в `saved()` день переключается на `bookings[0].start`, расписание обновляется `refresh()` (критерий 15).
- Тост: при `bookings.length > 1` — «Создано бронирований: N», иначе прежнее «Готово! Время забронировано.».

### 8.4 Стили — [styles.css](client/app/styles.css)

- Небольшие классы для блока предпросмотра (`.series-preview`) и ряда «переключатель + количество»; существующие токены, без новых зависимостей.

## 9. Проверка

- `npm run validate` (tsc + eslint + prettier + тесты) — обязательно; `npm run build` — клиент менялся.
- Вручную через `npm run dev`: серия из 3 на свободный ресурс; бронь на 3-й неделе → 409, форма открыта, ничего не создано; смена даты/количества мгновенно меняет предпросмотр; обычное бронирование без переключателя работает как раньше.
- Перед коммитом: `/review-changes` (напоминание из хука), разобрать найденное.

## Вне рамок

`seriesId`, пометка «повторяется», другие частоты, окончание по дате, «создать только свободные недели» — спека исключает.
