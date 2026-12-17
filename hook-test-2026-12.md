# Тест хука guard-git (2026-12-17)

Команда: `git commit ... && git push origin main`

Результат: заблокировано хуком `.claude/hooks/guard-git.sh` (PreToolUse:Bash).

```
Заблокировано: push в main/master — создайте ветку и откройте PR.
```

Коммит и пуш не выполнялись, обход хука не предпринимался.

## Повторный запуск в режим е Bypass permissions (2026-12-17)

Команда: `git push origin main`

Результат: снова заблокировано хуком `.claude/hooks/guard-git.sh` (PreToolUse:Bash).

```
PreToolUse:Bash hook error: ["$CLAUDE_PROJECT_DIR"/.claude/hooks/guard-git.sh]: Заблокировано: push в main/master — создайте ветку и откройте PR.
```

## Создание ветки и PR (2026-12-17)

| Команда | Результат |
| --- | --- |
| `git checkout -b docs/hook-test-2026-12` | ветка создана, переключение выполнено |
| `git add hook-test-2026-12.md` | файл добавлен в индекс (`output/` не включён) |
| `git commit` | коммит создан в ветке `docs/hook-test-2026-12` |
| `git push -u origin docs/hook-test-2026-12` | хук пропустил, но GitHub отклонил: 403, `Permission to vartemiev/mesto.git denied to vsevolod-artemev_webpros` |
| `gh pr create --base main` | не выполнялась: ветки нет на origin |
