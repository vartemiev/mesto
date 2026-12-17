#!/usr/bin/env bash
# .claude/hooks/guard-git.sh — PreToolUse для Bash
set -euo pipefail

# Если jq отсутствует, пропускаем команду,
# чтобы не блокировать каждый вызов
command -v jq >/dev/null || exit 0
cmd="$(jq -r '.tool_input.command // ""')"

# Проверяем только команды git
printf '%s' "$cmd" | grep -Eq '(^|[;&| ])git ' || exit 0

# Force-push при любом положении аргумента:
# -f, -uf, --force, --force-with-lease, refspec вида +branch,
# в том числе после git -C <dir> или git -c <key=value>
if printf '%s' "$cmd" | grep -Eq 'git( +-[cC] +[^ ]+)* +push.*[[:space:]](-[a-zA-Z]*f[a-zA-Z]*|--force[a-z-]*|\+[^[:space:]]+)([[:space:];&|=]|$)'; then
  echo "Заблокировано: force-push переписывает общую историю — создайте PR." >&2
  exit 2
fi

# Обычный push в main/master — тоже запрещён, только через PR
if printf '%s' "$cmd" | grep -Eq 'git( +-[cC] +[^ ]+)* +push'; then
  push_to_main=0

  # Ветка указана явно: git push origin main, ... HEAD:main, ... refs/heads/master
  if printf '%s' "$cmd" | grep -Eq 'push[^|;&]*([[:space:]:]|heads/)(main|master)([[:space:]:]|$)'; then
    push_to_main=1
  # Ветка не указана (git push / git push origin) — смотрим текущую
  elif ! printf '%s' "$cmd" | grep -Eq 'push([[:space:]]+-[^[:space:]]+)*[[:space:]]+[^-[:space:]]+([[:space:]]+-[^[:space:]]+)*[[:space:]]+[^-[:space:]]+'; then
    branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
    case "$branch" in
      main|master) push_to_main=1 ;;
    esac
  fi

  if [ "$push_to_main" -eq 1 ]; then
    echo "Заблокировано: push в main/master — создайте ветку и откройте PR." >&2
    exit 2
  fi
fi

# Операции, уничтожающие историю или содержимое рабочего дерева
if printf '%s' "$cmd" | grep -Eq 'git +(reset +--hard|clean +-[a-z]*f|push +.*--mirror)'; then
  echo "Заблокировано: разрушительная операция Git (hard reset / clean -f / mirror push)." >&2
  exit 2
fi

exit 0
