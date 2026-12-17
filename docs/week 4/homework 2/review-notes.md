# Ревью: редактирование заметки у брони (`PATCH /api/bookings/:id`)

Проверено: [writer-notes.md](writer-notes.md) и незакоммиченный дифф на ветке `pattern-run` —
[booking-controller.ts](../../../server/controllers/booking-controller.ts),
[api.ts](../../../server/routes/api.ts),
[booking-service.ts](../../../server/services/booking-service.ts),
[repositories.ts](../../../server/services/repositories.ts),
[validation.ts](../../../server/services/validation.ts),
[sqlite-booking-repository.ts](../../../server/repositories/sqlite-booking-repository.ts),
[booking-note-update.test.ts](../../../server/tests/booking-note-update.test.ts),
[CLAUDE.md](../../../CLAUDE.md).

Прогоны: `npm run check` и `npm run lint` проходят. Новый файл тестов проходит (9/9). `npm run test:dom`
при отдельном запуске проходит (17/17).

Итог: CRITICAL и IMPORTANT замечаний нет. Валидация, параметризованный SQL, формат ошибок и порядок проверок
соответствуют контракту из writer-notes и требованиям безопасности в CLAUDE.md.

## Сводка

| #   | Категория  | Кратко                                                                        |
| --- | ---------- | ----------------------------------------------------------------------------- |
| 1   | SUGGESTION | `UPDATE` и `SELECT` — два отдельных запроса, при гонке ответ может быть `200` без тела |
| 2   | SUGGESTION | Нет HTTP-тестов на завершённую встречу, тело-не-объект и отсутствие `Content-Type` |
| 3   | SUGGESTION | Нет теста на решение 5: правка одной брони серии не трогает остальные         |
| 4   | SUGGESTION | Разбор `:id` продублирован в `cancel` и `updateNote`                           |
| 5   | SUGGESTION | `{ "note": null }` сохраняет строку `"null"`, а клиент ждёт очистку               |
| 6  | SUGGESTION | В разделе Booking invariants не упомянуто правило «завершённую нельзя изменить» |

## Замечания

### 1. SUGGESTION — неатомарное чтение после `UPDATE`

В [sqlite-booking-repository.ts:73-77](../../../server/repositories/sqlite-booking-repository.ts:73)
`UPDATE`, а затем `SELECT`, выполняются отдельными автокоммит-запросами. Если между ними другое
соединение удалит бронь, `get()` вернёт `undefined`. Каст `as unknown as Booking` это спрячет, и
контроллер ответит `200` с пустым телом вместо обещанного `404`. Внутри одного процесса с
синхронным `DatabaseSync` такого не случится, но CLAUDE.md прямо рассматривает независимые
соединения.

Проверка «встреча завершена» в
[booking-service.ts:122](../../../server/services/booking-service.ts:122) тоже идёт по схеме
«прочитал, затем записал». Для заметки это безвредно, но стоит знать.

**Что сделать:** один запрос
`UPDATE bookings SET note = ? WHERE id = ? RETURNING *` и `undefined`, если строк нет.

### 2. SUGGESTION — пробелы в HTTP-покрытии

Ветки контракта из таблицы writer-notes проверены через сервис, но не все — по HTTP:

- завершённая встреча → `400` с `{ "error": "Завершённую встречу нельзя изменить." }`;
- тело-не-объект (`[]`, `"x"`, `null`) по HTTP;
- запрос без `Content-Type: application/json`: в Express 5 `req.body` будет `undefined`, ожидается
  `400` «Ожидается JSON-объект.»;
- `PATCH /api/bookings/0` и `/api/bookings/1.5`: путь через регулярку контроллера.

Test plan требует хотя бы один случай некорректного ввода на каждую границу процесса. Сейчас это
выполнено, но статус «завершена → 400» по HTTP ничем не закреплён.

### 3. SUGGESTION — нет теста на «только одна бронь серии»

Решение 5 (меняется одна бронь, не вся серия) — заметное поведенческое решение, но тестом оно не
закреплено. Стоит добавить кейс: создать серию через `createSeries`, изменить заметку у одной
встречи и проверить, что у остальных осталась исходная.

### 4. SUGGESTION — дублирование разбора id

Регулярка `/^\d+$/` с `Number(...)` повторяется в `cancel` и `updateNote` в
[booking-controller.ts:15](../../../server/controllers/booking-controller.ts:15) и
[booking-controller.ts:19](../../../server/controllers/booking-controller.ts:19). Лучше вынести её в
локальную функцию `routeId(req.params.id)`, чтобы следующий маршрут с `:id` разбирал его так же.

### 5. SUGGESTION — `null` как значение заметки при редактировании

При создании `null` → `"null"` — это сознательное решение спеки, и writer-notes его переносит. Но
для PATCH клиент почти наверняка отправит `{ "note": null }`, чтобы очистить заметку, а получит
текст `"null"` и `200`. Решение должен принять владелец спеки. Варианты: отклонять не-строки в
`noteUpdate()` с `400` или описать в контракте, что очистка возможна только через
`{ "note": "" }`. Сейчас это видно лишь из теста
[booking-note-update.test.ts:114](../../../server/tests/booking-note-update.test.ts:114).

### 6. SUGGESTION — документация инвариантов

В разделе Booking invariants CLAUDE.md перечислено, что проверяет сервис помимо SQL: «duration,
future start and cancellation rules». Новое правило «завершённую встречу нельзя изменить» туда не
вошло. Сейчас оно описано только в пункте про `note`. Стоит добавить его в этот перечень, чтобы
при правке правил отмены не забыть про правку заметки. Связанный момент: если позже появится
UI-редактирование (решение 8), правило придётся повторить в форме.
