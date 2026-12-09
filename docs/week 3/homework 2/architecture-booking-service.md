# Архитектура booking-service.ts

Карта модуля `server/services/booking-service.ts`: точки входа, компоненты, потоки данных и внешние зависимости.

```mermaid
flowchart TB
    Client["Клиент: client/lib/api.ts"]

    subgraph Entry["Точки входа (HTTP)"]
        R1["GET /api/bookings"]
        R2["POST /api/bookings"]
        R3["POST /api/bookings/series"]
        R4["DELETE /api/bookings/:id"]
    end

    Routes["routes/api.ts<br/>createApiRouter"]
    Ctrl["controllers/booking-controller.ts<br/>list · create · series · cancel"]

    subgraph Svc["services/booking-service.ts"]
        direction TB
        List["list()"]
        Create["create()"]
        Series["createSeries()"]
        Cancel["cancel()"]
        Parse["parseBooking()<br/>общая валидация"]
        Assert["assertBookable()<br/>ресурс есть и не в архиве"]
    end

    subgraph Deps["Зависимости сервиса"]
        Val["services/validation.ts<br/>object · positiveId · text · note"]
        Shared["shared/types.ts<br/>SLOT · MAX_DURATION · WEEK<br/>MIN/MAX_SERIES · лимиты полей"]
        Err["errors.ts<br/>AppError · RepositoryConflictError"]
    end

    subgraph Contracts["Контракты: services/repositories.ts"]
        BR["BookingRepository<br/>list · findById · create<br/>createMany · delete"]
        RR["ResourceRepository<br/>findById"]
    end

    subgraph Infra["Внешние зависимости"]
        SB["repositories/sqlite-booking-repository.ts"]
        SR["repositories/sqlite-resource-repository.ts"]
        DB[("SQLite node:sqlite<br/>schema.ts: STRICT, CHECK,<br/>триггер prevent_overlap")]
    end

    Container["container.ts<br/>createServices(db)<br/>внедрение зависимостей"]
    EH["middleware/error-handler.ts<br/>AppError → 400/404/409<br/>иначе 500"]

    Client --> R1 & R2 & R3 & R4
    R1 & R2 & R3 & R4 --> Routes --> Ctrl
    Ctrl --> List & Create & Series & Cancel

    Create --> Parse --> Assert
    Series --> Parse
    Series --> Assert
    Parse --> Val
    Parse --> Shared
    Assert -->|findById| RR
    List --> BR
    Create -->|create| BR
    Series -->|createMany, атомарно| BR
    Cancel -->|findById, delete| BR

    BR -.реализует.-> SB
    RR -.реализует.-> SR
    SB --> DB
    SR --> DB
    DB -->|"booking_overlap"| SB
    SB -->|RepositoryConflictError| Svc
    Svc -->|AppError| EH
    EH -->|"{ error: ... }"| Client
    Ctrl -->|"200 / 201 / 204"| Client

    Container -.создаёт и внедряет.-> Svc
    Container -.-> SB
    Container -.-> SR
```

## Как читать

- **Вход:** четыре маршрута из [api.ts](../../../server/routes/api.ts) идут в [booking-controller.ts](../../../server/controllers/booking-controller.ts), а оттуда в методы [booking-service.ts](../../../server/services/booking-service.ts).
- **Валидация:** `parseBooking` общая для `create` и `createSeries`. Помощники лежат в [validation.ts](../../../server/services/validation.ts), константы в [shared/types.ts](../../../shared/types.ts).
- **Хранилище:** сервис знает только контракты из [repositories.ts](../../../server/services/repositories.ts). SQLite-адаптеры [sqlite-booking-repository.ts](../../../server/repositories/sqlite-booking-repository.ts) и [sqlite-resource-repository.ts](../../../server/repositories/sqlite-resource-repository.ts) подставляет [container.ts](../../../server/container.ts).
- **Конфликт времени:** триггер `prevent_overlap` из [schema.ts](../../../server/database/schema.ts) бросает `booking_overlap`. Адаптер превращает его в `RepositoryConflictError`, сервис в `AppError('conflict')`, а [error-handler.ts](../../../server/middleware/error-handler.ts) в ответ 409.
- **Единственная внешняя зависимость:** SQLite. Сервис напрямую от неё не зависит, только через интерфейсы репозиториев.

## Неявные предположения

1. Пересечения ловит только триггер. Сервис их не проверяет, он целиком полагается на БД. Если подставить другой BookingRepository, он обязан сам бросать RepositoryConflictError и гарантировать атомарность createMany. Из типа интерфейса это не следует, это только комментарий в repositories.ts.
2. Определение конфликта по подстроке. isOverlap (server/repositories/sqlite-booking-repository.ts:6) ищет booking_overlap в error.message. Любое изменение текста в триггере тихо превратит 409 в 500.
3. Права и владелец не проверяются. Любой клиент может отменить любую бронь по id. Предполагается, что сервис работает локально без авторизации
