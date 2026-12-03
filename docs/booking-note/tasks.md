# Задачи: заметка к бронированию

Разбивка [plan.md](plan.md) на 4 атомарные задачи. Каждая — отдельный коммит, после которого `npm run validate` зелёный. Порядок: A → B → C → D.

## Задача A. Хранение: тип, БД, репозиторий

- [shared/types.ts](../../shared/types.ts): `NOTE_MAX = 200`, `Booking.note: string`, `BookingInput` с необязательным `note`.
- [schema.ts](../../server/database/schema.ts): колонка `note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200)`.
- [connection.ts](../../server/database/connection.ts): идемпотентная миграция через `PRAGMA table_info(bookings)` и `ALTER TABLE ... ADD COLUMN`. Сначала проверить, принимает ли `ADD COLUMN` с `CHECK` в `STRICT`-таблице; если нет — `CHECK` только в `CREATE TABLE`.
- [sqlite-booking-repository.ts](../../server/repositories/sqlite-booking-repository.ts): `note` в обоих `INSERT` (`create`, `createMany`), SQL статичный, значения через `?`.
- Тесты: миграция старой БД без колонки, повторный `openDatabase`, правка существующих `deepEqual` под `note: ""` (критерии 6, 7, 23).

## Задача B. Валидация и сервис

- [validation.ts](../../server/services/validation.ts): хелпер `note(value: unknown): string`. Порядок шагов: приведение к тексту (`JSON.stringify` для не-строк) → `\r\n`/`\r` → `\n` → удаление управляющих символов, кроме `\n` и `\t` → `trim()` → проверка `length > NOTE_MAX` с ошибкой «Заметка: не более 200 символов.».
- [booking-service.ts](../../server/services/booking-service.ts): `note` в `parseBooking`, передача в `create` и во все элементы `createSeries`.
- Тесты: граничные случаи нормализации (`"а\u0000б\r\nв"`, 200/201 символов, `null`, массив, объект) и HTTP-сценарии (с заметкой и без, серия, 400 без создания встреч, `Content-Type`, 413) — критерии 1–5, 8–16, 18–22, 24.

## Задача C. Клиент: форма и карточка

- [BookingForm.tsx](../../client/features/bookings/BookingForm.tsx): `<textarea>` «Заметка» без `maxLength`, счётчик «осталось N» по `trim().length`, при отрицательном значении — класс ошибки и `disabled` у «Забронировать», `note` в `payload`.
- [BookingDetails.tsx](../../client/features/bookings/BookingDetails.tsx): блок заметки только при непустом значении, через `{booking.note}` без `dangerouslySetInnerHTML`, комментарий про XSS.
- [styles.css](../../client/app/styles.css): стили счётчика и ошибки поля рядом с `.form .field-hint`; для значения заметки `white-space: pre-wrap` и `overflow-wrap: anywhere`.
- Не трогать [BookingRow.tsx](../../client/features/bookings/BookingRow.tsx) и [Timeline.tsx](../../client/features/schedule/Timeline.tsx).

## Задача D. Документация и приёмка

- [CLAUDE.md](../../CLAUDE.md): строка про `note` в «Booking invariants» (≤200, приведение к тексту, только при создании, SQL CHECK + сервис + форма согласованы). [AGENTS.md](../../AGENTS.md) — синхронизировать, если дублирует.
- `npm run validate` и `npm run build`.
- Вручную в браузере (критерии 25–28): заметка с текстом и без, счётчик на 195/201 символах, серия из 3 встреч, `<img src=x onerror=alert(1)>`, слово из 200 символов, многострочная заметка.
- Миграция на копии `data/mesto.sqlite`: двойной запуск, колонка есть, брони на месте, `note: ""`.
- `curl` по примерам из спеки (`\u0000`, массив из 100 чисел).
- `/review-changes` перед коммитом; коммитить выборочно, рабочее дерево уже содержит посторонние изменения.
