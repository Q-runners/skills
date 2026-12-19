#!/bin/bash
# Ставит зеркало банка на свой сервер. Запуск с Mac из папки банка:
#   ./deploy/vps/install.sh              зеркало файлов: /srv/shared/q-runners/{source,site}, обновление раз в 15 минут
#   ./deploy/vps/install.sh --serve      то же + раздача сайта nginx'ом на 127.0.0.1:3300 (docker)
# Адрес сервера (user@host) берётся из переменной SERVER или из файла deploy/vps/server.local.
# server.local в репозиторий не попадает: он публичный.
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${SERVER:-}" ] && [ -f server.local ]; then SERVER=$(head -1 server.local); fi
[ -n "${SERVER:-}" ] || { echo "Не указан сервер. Запусти: SERVER=user@host ./deploy/vps/install.sh, или впиши user@host в deploy/vps/server.local" >&2; exit 1; }
ROOT="${ROOT:-/srv/shared/q-runners}"
REPO=$(node -p "require('../../hub.config.json').repo")
REPO_URL="https://github.com/$REPO.git"
SERVE=0
[ "${1:-}" = "--serve" ] && SERVE=1

echo "1/3 Папка $ROOT на $SERVER (может спросить пароль sudo)…"
ssh -t "$SERVER" "sudo mkdir -p '$ROOT' && sudo chown \"\$(id -u):\$(id -g)\" '$ROOT'; command -v git >/dev/null || sudo apt-get install -y git"

echo "2/3 Ставлю mirror.sh и cron (каждые 15 минут), первая синхронизация…"
scp -q mirror.sh nginx.conf "$SERVER:$ROOT/"
CRON_LINE="*/15 * * * * REPO_URL=$REPO_URL ROOT=$ROOT $ROOT/mirror.sh >> $ROOT/mirror.log 2>&1"
ssh "$SERVER" "chmod +x '$ROOT/mirror.sh' \
  && (crontab -l 2>/dev/null | grep -v 'q-runners/mirror.sh'; echo '$CRON_LINE') | crontab - \
  && REPO_URL='$REPO_URL' ROOT='$ROOT' '$ROOT/mirror.sh'"

if [ "$SERVE" = 1 ]; then
  echo "3/3 Раздача сайта на 127.0.0.1:3300…"
  ssh "$SERVER" "test -d '$ROOT/site/.git'" \
    || { echo "Ветки site ещё нет: сначала опубликуй банк (./scripts/publish.sh) и дождись выкладки, потом повтори с --serve."; exit 1; }
  ssh -t "$SERVER" "sudo docker rm -f q-runners-site >/dev/null 2>&1; sudo docker run -d --name q-runners-site --restart unless-stopped \
    -p 127.0.0.1:3300:80 \
    -v '$ROOT/site:/usr/share/nginx/html:ro' \
    -v '$ROOT/nginx.conf:/etc/nginx/conf.d/default.conf:ro' \
    nginx:alpine >/dev/null && echo 'Сайт раздаётся на сервере: http://127.0.0.1:3300'"
  echo "Открыть его в своей сети Tailscale: ssh -t $SERVER 'sudo tailscale serve --bg --https=8444 http://127.0.0.1:3300'"
else
  echo "3/3 Раздачу сайта пропускаю (добавь --serve, если нужна)."
fi

cat <<EOF

Зеркало работает.
  Скиллы на сервере:  $ROOT/source/skills/
  Готовый сайт:       $ROOT/site/
  Журнал:             ssh $SERVER 'tail $ROOT/mirror.log'
EOF
