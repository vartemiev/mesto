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

# Операции, уничтожающие историю или содержимое рабочего дерева
if printf '%s' "$cmd" | grep -Eq 'git +(reset +--hard|clean +-[a-z]*f|push +.*--mirror)'; then
  echo "Заблокировано: разрушительная операция Git (hard reset / clean -f / mirror push)." >&2
  exit 2
fi

exit 0
