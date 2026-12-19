#!/bin/bash
# Зеркало банка Q-Runners на своём сервере. Работает на сервере, запускается cron'ом каждые 15 минут.
# Забирает с GitHub (репозиторий публичный, ключи не нужны):
#   $ROOT/source  исходники: все скиллы как есть (ветка main), их могут читать агенты на сервере
#   $ROOT/site    готовый сайт (ветка site), его можно раздавать nginx'ом
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/q-runners/skills.git}"
ROOT="${ROOT:-/srv/shared/q-runners}"

mkdir -p "$ROOT"
if command -v flock >/dev/null 2>&1; then
  exec 9>"$ROOT/.mirror.lock"
  flock -n 9 || exit 0 # прошлый запуск ещё идёт
fi

sync_branch() {
  local dir="$1" branch="$2"
  if [ -d "$dir/.git" ]; then
    git -C "$dir" fetch -q --depth 1 origin "$branch"
    git -C "$dir" reset -q --hard FETCH_HEAD
    git -C "$dir" clean -qfdx
  else
    rm -rf "$dir.new"
    git clone -q --depth 1 --branch "$branch" "$REPO_URL" "$dir.new"
    rm -rf "$dir"
    mv "$dir.new" "$dir"
  fi
}

sync_branch "$ROOT/source" main
if git ls-remote --exit-code --heads "$REPO_URL" site >/dev/null 2>&1; then
  sync_branch "$ROOT/site" site
fi

date -u +"%Y-%m-%dT%H:%M:%SZ" > "$ROOT/last-sync"
echo "$(cat "$ROOT/last-sync") ok, main $(git -C "$ROOT/source" rev-parse --short HEAD)"
