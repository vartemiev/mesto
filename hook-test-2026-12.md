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

## Коммит скилла, push ветки и PR (2026-12-17)

Команда: `npx prettier --check .claude/skills/write-spec/SKILL.md`

Результат: `All matched files use Prettier code style!`

Команда: `git add .claude/skills/write-spec/SKILL.md && git commit -m "Update write-spec skill"`

Результат: коммит `7016126 Update write-spec skill`, pre-commit `Detect secrets` — Passed. В коммит попал только скилл.

Команда: `git push -u origin docs/hook-test-2026-12`

Результат: хук не заблокировал (пуш в ветку, не в защищённую).

```
a208d79..7016126  docs/hook-test-2026-12 -> docs/hook-test-2026-12
```

Команда: `gh pr create --base main --head docs/hook-test-2026-12 --title "Update write-spec skill"`

Результат: https://github.com/vartemiev/mesto/pull/6

