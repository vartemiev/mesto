# План: заметка к бронированию

## Context

Спека [spec-booking-note-2026-12.md](/Users/vartemev/AI course/mesto/docs/spec-booking-note-2026-12.md) (v2): необязательное поле `note` (≤ 200 символов) задаётся только при создании брони (в т.ч. серии), хранится как обычный текст, показывается только в карточке брони. Не-строки приводятся к тексту, управляющие символы вычищаются, XSS/SQLi закрываются отображением как текста и параметризованными запросами. Порядок слоёв сохраняется: shared → database → repository → service → client.

Контроллеры и роуты не меняются — `req.body` уходит в сервис как `unknown`, а `SELECT *` сам вернёт новую колонку.

## Файлы

### 1. [shared/types.ts](shared/types.ts)

- `Booking` получает `note: string`.
- `NOTE_MAX = 200` — общая константа для сервера и клиента.
- `BookingInput` = `Omit<Booking, 'id' | 'createdAt' | 'note'> & { note?: string }` (клиент может не слать поле). `SeriesInput` строится от него и не меняется.
- Контракты `Omit<Booking, 'id'>` в [repositories.ts](server/services/repositories.ts) менять не нужно: `note` в них станет обязательным автоматически, `tsc` покажет все места, где его забыли.

### 2. [server/database/schema.ts](server/database/schema.ts)

- В `CREATE TABLE bookings` добавить `note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200)`.
- Триггер `prevent_overlap` и индексы не трогаем.

### 3. [server/database/connection.ts](server/database/connection.ts)

- `migrate()`: сейчас проверяет только `resources`. Добавить `PRAGMA table_info(bookings)` и, если нет колонки `note`, `ALTER TABLE bookings ADD COLUMN note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200)`. Идемпотентно (критерий 23); у старых броней будет `''` (критерий 7).

### 4. [server/services/validation.ts](server/services/validation.ts)

- Новый хелпер `note(value: unknown): string` (существующий `text()` не подходит: он отвергает не-строки). Порядок:
  1. `undefined` → `''`;
  2. строка — как есть; иначе `JSON.stringify(value)` (`null`→`"null"`, числа/булевы/объекты/массивы по критериям 9–12);
  3. `\r\n` и `\r` → `\n`;
  4. удалить управляющие символы, кроме `\n` и `\t` (регэксп `/[^\P{Cc}\n\t]/gu`, а не литералы `\u0000` — иначе сработает `no-control-regex`);
  5. `trim()`;
  6. `length > NOTE_MAX` → `AppError('validation', 'Заметка: не более 200 символов.')` (точная фраза из спеки).
- Нормализация до обрезки и проверки длины — иначе критерий 5 и пример `"а\u0000б\r\nв"` дадут неверную длину.

### 5. [server/services/booking-service.ts](server/services/booking-service.ts)

- `parseBooking`: добавить `const note = noteValue(data.note)` после `organizer`, вернуть в объекте. Через `parseBooking` идут и `create`, и `createSeries`, поэтому заметка в серии и ошибка 400 без создания встреч (критерии 8, 16) получаются сами.
- `create`: передать `note` в `bookings.create`. `createSeries`: `...base` уже несёт `note`; проверить, что она попадает во все элементы.

### 6. [server/repositories/sqlite-booking-repository.ts](server/repositories/sqlite-booking-repository.ts)

- Оба `INSERT` (`create` и `createMany`): добавить колонку `note` и ещё один `?`. SQL остаётся статичным, значения через параметры (lint-правило, критерий 18).

### 7. [client/features/bookings/BookingForm.tsx](client/features/bookings/BookingForm.tsx)

- Состояние `note`; `<textarea>` «Заметка» после «Организатора», `placeholder="Например, нужен проектор и маркеры"`. Без `maxLength`: иначе браузер не даст ввести 201-й символ и «−1» из критерия 25 не появится.
- Счётчик «осталось N» (`NOTE_MAX - note.trim().length`), при отрицательном значении — класс ошибки на поле и `disabled` у «Забронировать» (критерий 25).
- В `payload` добавить `note`; серия получает его через `{ ...payload, count }`.
- Длину считать тем же `trim().length`, что и на сервере.

### 8. [client/features/bookings/BookingDetails.tsx](client/features/bookings/BookingDetails.tsx)

- Блок заметки в `<dl>` (с иконкой) только при `booking.note` — иначе не рендерится (критерий 27). Выводить как `{booking.note}` в JSX, **без** `dangerouslySetInnerHTML` (критерий 17).

### 9. [client/app/styles.css](client/app/styles.css)

- Стили счётчика и состояния ошибки поля (рядом с `.form .field-hint`, строка 1121).
- Для значения заметки: `white-space: pre-wrap` (переносы, критерий 26) и `overflow-wrap: anywhere` (длинное слово, критерий 28; на `.booking-details dd` оно уже есть, `pre-wrap` нужно добавить отдельным классом).

### 10. [server/tests/booking.test.ts](server/tests/booking.test.ts)

Названия на русском. Сервис + HTTP по критериям: 1–5, 6–7 (старая БД: создать таблицу без колонки, открыть через `openDatabase`), 8, 9–14 (таблица не-строк), 15–16, 18–20, 21 (`Content-Type`), 22 (413), 23 (повторный `openDatabase` ничего не ломает), 24. Клиентские критерии 25–28 автотестами не покрыты (в проекте нет клиентских тестов) — проверяются вручную.

### 11. Документация

- [CLAUDE.md](CLAUDE.md): в «Booking invariants» одна строка про `note` (≤200, приведение к тексту, только при создании, SQL CHECK + service + форма должны совпадать). [AGENTS.md](AGENTS.md) — если он дублирует CLAUDE.md, синхронизировать.

## Риски

1. **Длина: JS vs SQL.** `String.length` считает UTF-16 единицы (эмодзи = 2), SQLite `length()` — символы (эмодзи = 1). SQL `CHECK` мягче сервиса и никогда не отвергнет то, что пропустил сервис. Приемлемо, но «одинаковые правила» из CLAUDE.md выполнены не буквально — зафиксировать комментарием.
2. **Приведение `null` → `"null"`.** По спеке (критерий 10), но это неочевидное поведение: клиент, приславший `note: null` ради «очистить», получит текст «null». Спека это сознательно требует; в тесте и комментарии пометить.
3. **Порядок нормализации.** Любая перестановка шагов (обрезка до удаления управляющих, проверка длины до замены `\r\n`) ломает критерии 3, 5, 19, 20. Покрыть граничными тестами.
4. **Миграция на живой БД.** `ALTER TABLE … ADD COLUMN` с `NOT NULL` разрешён только с непустым `DEFAULT` (используем `''`). Проверить, что `CHECK` в `ADD COLUMN` принимается для `STRICT`-таблицы на установленной версии `node:sqlite`; если нет — оставить `CHECK` только в `CREATE TABLE`, а в миграции без него (проверка тогда только на сервисе).
5. **Регрессия существующих тестов.** Тесты, сравнивающие брони целиком (`deepEqual`), начнут видеть лишнее поле `note: ""`. Просмотреть строки около 153, 212, 218, 357, 361 в [booking.test.ts](server/tests/booking.test.ts).
6. **Форма без `maxLength`.** Нужна для счётчика «−1», но пользователь может вставить очень длинный текст; серверный лимит тела 16 КБ вернёт 413 — клиент должен показать ошибку, а кнопка и так заблокирована при > 200.
7. **XSS.** Защита держится на том, что никто потом не добавит `dangerouslySetInnerHTML` или `innerHTML` для заметки; стоит оставить комментарий у блока в `BookingDetails`. Вручную проверить `<img src=x onerror=alert(1)>` в карточке.
8. **Отсутствует PATCH и отображение в списке** — это Out of scope, но нужно не потянуть заметку в [BookingRow.tsx](client/features/bookings/BookingRow.tsx) и [Timeline.tsx](client/features/schedule/Timeline.tsx) по привычке.
9. **Рабочее дерево уже грязное** (`.claude-tool-log.txt`, `.claude/skills/write-spec/`, `.codex/`, сама спека не закоммичена). Коммитить выборочно, только файлы этой задачи. SessionStart-хук требует `/review-changes` перед коммитом.

## Проверка

- `npm run validate` (типы + lint + prettier + тесты), `npm run build` (меняется клиент).
- `npm run dev`, вручную в браузере: бронь с заметкой и без; счётчик на 195/201 символах; серия из 3 встреч с заметкой; `<img src=x onerror=alert(1)>`; слово из 200 символов без пробелов; многострочная заметка.
- Миграция: взять копию старой БД из `data/mesto.sqlite` (до изменения), запустить сервер дважды — колонка появилась, брони на месте, `note: ""`.
- `curl` по примерам из раздела 3 спеки (`\u0000`, массив из 100 чисел).
