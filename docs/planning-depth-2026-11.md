Effort: Extra high

# Шаг 1 плана «Теги бронирований»: общие типы

## Context

`plan--2026-11.md` вводит теги бронирований. Первый шаг — «Общие типы» в `shared/types.ts`: поле `tags` в `Booking` и общие константы правил, которые позже используют сервер и клиент.

Если сделать `tags: string[]` обязательным, `npm run check` упадёт в `../server/services/booking-service.ts` (вызов `bookings.create` без `tags`). Поэтому, по согласованию с пользователем, сервис временно передаёт `tags: []`, чтобы `npm run validate` оставался зелёным до следующих шагов.

## Изменения

**`../shared/types.ts`**

- В `Booking` добавить `tags: string[];` (после `organizer`). `BookingInput` получит поле автоматически.
- Добавить константы рядом с `SLOT`/`MAX_DURATION`:
  ```ts
  export const MAX_TAGS = 5;
  export const MAX_TAG_LENGTH = 30;
  export const BOOKING_TAG_PRESETS = ['Тимбилдинг', 'Игры', 'Пиво', 'Пицца'] as const;
  ```

**`../server/services/booking-service.ts`** (временная заглушка)

- В `create`: `bookings.create({ resourceId, title, organizer, tags: [], start, end, createdAt: now })`. На шаге «Сервис» заменяется на `tags(data.tags)`.

Остальное не трогаем:

- репозиторий приводит строки через `as unknown as Booking`, поэтому компилируется без изменений;
- клиент не использует `BookingInput`;
- контракт `BookingRepository.create(Omit<Booking, 'id'>)` получит `tags` из типа сам.

## Verification

- `npm run validate` (check + lint + format:check + tests) должен пройти.
- `npm run build`: клиент импортирует `../shared/types.ts`, поэтому нужно проверить, что сборка проходит.

---

Effort: ultrathink

# Шаг 1 плана «Теги бронирований»: общие типы (режим «ultrathink», 2026-11-20)

Ниже — фактический результат выполнения, а не план: шаг уже реализован.

## Что сделано

Изменён **только** `../shared/types.ts`.

- В `Booking` добавлено поле `tags: string[];` после `organizer`. `BookingInput` (`Omit<Booking, 'id' | 'createdAt'>`) получает его автоматически; в коде этот тип сейчас нигде не используется, поэтому на остальное он не влияет.
- Рядом с `SLOT`/`MAX_DURATION` добавлены константы с коротким комментарием о правилах (обрезка пробелов, сравнение повторов через `toLocaleLowerCase('ru-RU')`):
  ```ts
  export const MAX_TAGS = 5;
  export const MAX_TAG_LENGTH = 30;
  export const BOOKING_TAG_PRESETS: readonly string[] = ['Тимбилдинг', 'Игры', 'Пиво', 'Пицца'];
  ```

## Решения и их причины

**`readonly string[]` вместо `as const`.** При `as const` тип элементов сужается до литералов `'Тимбилдинг' | 'Игры' | 'Пиво' | 'Пицца'`, и на клиенте проверка вида `BOOKING_TAG_PRESETS.includes(tag)` для произвольной строки из поля ввода не проходит проверку типов. Аннотация `readonly string[]` сохраняет защиту общего массива от изменений и не создаёт этой проблемы на шаге с `BookingForm.tsx`.

**Заглушка `tags: []` в сервисе не добавлена.** Это расхождение с разделом «Effort: Extra high» выше: там заглушка описана как согласованная с пользователем, но в этом сеансе такого согласования не было — вариант был предложен пользователю после выполнения шага.

Причина отказа: заглушка делает `npm run check` зелёным, но репозиторий на этом шаге ещё не сохраняет и не читает теги, поэтому в ответах API поля `tags` не будет, хотя тип его уже обещает. Такое расхождение не поймают ни компилятор, ни тесты. Оставленная ошибка типов, наоборот, точно указывает на следующий незакрытый шаг. Компромисс в том, что после шага 1 `npm run validate` не проходит целиком.

## Результаты проверок

- `npm run check` — одна ошибка, ожидаемая: `server/services/booking-service.ts(60,32)`, `Property 'tags' is missing in type ... but required in type 'Omit<Booking, "id">'`. Закрывается шагом «Сервис».
- `npm run lint` — чисто.
- `npm test` — 7 из 7 проходят (тесты запускаются без проверки типов, поэтому ошибка выше на них не влияет).
- `npm run format:check` — предупреждение только по `plan--2026-11.md`, он не менялся. Отдельно проверено: `shared/types.ts` проходит и `prettier --check`, и `eslint --max-warnings=0`.
- `npm run build` не запускался: клиентский код на этом шаге не менялся, а `check` внутри сборки упал бы на той же известной ошибке.

## Не сделано на этом шаге

- Описание `../shared/types.ts` в `CLAUDE.md` не обновлялось — это шаг «Документация» в конце плана.
- Коммит не создавался.
