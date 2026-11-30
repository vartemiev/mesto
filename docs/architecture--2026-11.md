# Архитектура сервера «Место»

Схема перенесена в Mermaid с рукописного наброска (ноябрь 2026). Стрелки направлены снизу вверх — от модуля к тому, кто его использует.

## Схема

```mermaid
flowchart BT
    index(["<b>server/index.ts</b><br/>точка входа<br/>• открывает базу<br/>• собирает зависимости<br/>• запускает сервер"])
    app(["<b>app.ts</b><br/>создаёт приложение"])
    container(["<b>container.ts</b><br/>создаёт сервисы,<br/>передаёт в них репозитории"])
    errorHandler["<b>errorHandler</b><br/>обработка ошибок"]
    routes["<b>API routes</b><br/>маршруты"]
    controllers["<b>/controllers</b>"]
    services["<b>/services</b>"]
    repositories["<b>/repositories</b><br/>работа с БД"]

    app --> index
    container --> index
    container --> app
    errorHandler --> app
    routes --> app
    controllers --> routes
    services --> controllers
    repositories --> container
    repositories --> services
```

[Открыть в Mermaid Live Editor](https://mermaid.live/edit#pako:eNp9U81q20AQfpVlTy0k1b0YQ0sP7S2Q3Koe1tKmEdhas171hxDwD6EBnwJ9gj6BLapauIn9CjOvkCfJ7EpeSQ2NwGL2-2a--WZWvuSRiiV_zfj5UH2NLoQ27O1ZmDJ6kjSW3158DHlv0J9I_UXqwEGvzKQXDPq9gQ76OIcd_oAtrBjkeA07-A0rxzxMfzHi5rDFKS4hhxUUOGewpmCDC5-DMypaQ4nTQ8aGgpyAGZRwRxIzEikbTUvvcUH0tq6gsKDy3L5D_ullZV-Mx7V5ijqebceNNYq3tt-eakv4S-AfKOCe4qJRiVRqRJJKXWv58zOK3g_NgMsjlwJ7hxVN25zZXnjNHLx3CqXbp7VTNhak1kq_F2k8lLoy0Ua8CbtGt8R1tXZ7JTu8IS0CYEt6lZxWmZGTSujNyYf63MjckcEp3tBvgXNc-jo7uVZDalkXBy3ElvtM-7Ek0aFHcDh2crQcq0lilE58XhtqVttMtKLFMriFn07EXzI7Pu5X3-o_N_Y8QZVP19tlqs10sdbMjqhyunM7opX4dGKf4fz8hz_IhSk_Ynwk9Ugksf2rXobcXMiRDOkQ8liei2xoQn5l00Rm1On3NCLK6EwSko1jYeS7RHzWYlTDV49bE769) — схема уже закодирована в ссылке.

## Примечания к переносу

- Сокращения с наброска раскрыты: «собирает зависим» → «собирает зависимости», «запуск сервер» → «запускает сервер», «репо» → «репозитории».
- Овалы с наброска (`index.ts`, `app.ts`, `container.ts`) показаны скруглёнными блоками, остальные подписи — прямоугольниками.

## Сверка с кодом

Схема в целом совпадает с реальными зависимостями, но два места на наброске упрощены:

- **`container.ts` → `app.ts`.** Напрямую эти файлы друг друга не вызывают: `app.ts` берёт из `container.ts` только тип `Services`. Готовые сервисы передаёт в приложение `../server/index.ts`: он вызывает `createServices(db)`, а затем `createApp(services)`.
- **`/repositories` → `/services`.** Сервисы не импортируют репозитории. Репозитории подключает к ним `container.ts`, и он же создаёт сами сервисы. Поэтому на схеме не хватает стрелки `services --> container`.
