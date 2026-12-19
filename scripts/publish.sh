#!/bin/bash
# Публикация банка на GitHub и включение сайта. Запуск с Mac из папки банка:
#   ./scripts/publish.sh
# Заранее (один раз, подробно в docs/SETUP.md):
#   1) создана организация на GitHub (имя из hub.config.json → repo);
#   2) brew install gh && gh auth login -s workflow,admin:org
# Скрипт можно запускать повторно: что уже сделано, он пропустит. После настройки DNS
# запусти его ещё раз: он увидит домен и привяжет его к сайту.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO=$(node -p "require('./hub.config.json').repo")
DOMAIN=$(node -p "require('./hub.config.json').domain || ''")
ORG="${REPO%%/*}"
NAME="${REPO#*/}"

step() { printf '\n== %s\n' "$*"; }
die() { printf '\nСТОП: %s\n' "$*" >&2; exit 1; }

step "1/7 Проверяю gh"
command -v gh >/dev/null || die "нет gh. Поставь: brew install gh && gh auth login -s workflow,admin:org"
gh auth status >/dev/null 2>&1 || die "gh не залогинен. Выполни: gh auth login -s workflow,admin:org"
SCOPES=$(gh api -i user 2>/dev/null | tr -d '\r' | awk -F': ' 'tolower($1)=="x-oauth-scopes"{print $2}')
case "$SCOPES" in
  *workflow*) ;;
  *) die "у gh нет права workflow, без него GitHub не примет файлы выкладки. Выполни: gh auth refresh -s workflow,admin:org" ;;
esac

step "2/7 Проверяю организацию $ORG"
ROLE=$(gh api "user/memberships/orgs/$ORG" -q .role 2>/dev/null || true)
[ "$ROLE" = "admin" ] \
  || die "ты не владелец организации $ORG (или её нет). Создай: https://github.com/account/organizations/new?plan=free (имя: $ORG). Если имя занято кем-то другим, возьми другое и поправь repo в hub.config.json."

step "3/7 Проверяю и собираю банк"
npm install --no-audit --no-fund --silent
npm run check
npm run build -- --catalog >/dev/null
echo "Сборка прошла"

step "4/7 Готовлю git"
[ -d .git ] || git init -q -b main
gh auth setup-git
if ! git config --local user.email >/dev/null; then
  LOGIN=$(gh api user -q .login)
  ID=$(gh api user -q .id)
  FULLNAME=$(gh api user -q '.name // .login')
  git config --local user.name "$FULLNAME"
  git config --local user.email "$ID+$LOGIN@users.noreply.github.com"
  echo "Коммиты будут от $FULLNAME со скрытой почтой GitHub (твоя настоящая почта в публичный репозиторий не попадёт)"
fi
git add -A
if git diff --cached --quiet; then
  echo "Новых изменений нет"
else
  git commit -q -m "Банк скиллов Q-Runners"
  echo "Изменения закоммичены"
fi

enable_pages() {
  gh api -X POST "repos/$REPO/pages" -f build_type=workflow >/dev/null 2>&1 \
    || gh api -X PUT "repos/$REPO/pages" -f build_type=workflow >/dev/null 2>&1
}

step "5/7 Репозиторий $REPO"
if ! gh repo view "$REPO" >/dev/null 2>&1; then
  gh repo create "$REPO" --public \
    --description "Открытый банк скиллов для AI-агентов. Open bank of skills for AI agents." \
    ${DOMAIN:+--homepage "https://$DOMAIN"} >/dev/null
  echo "Создан https://github.com/$REPO"
fi
gh repo edit "$REPO" --add-topic claude-code,claude-skills,agent-skills,ai-agents,claude-code-plugins >/dev/null 2>&1 || true
PAGES_READY=0
enable_pages && PAGES_READY=1
git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$REPO.git"
if git ls-remote --exit-code --heads origin main >/dev/null 2>&1; then
  git pull -q --rebase origin main # сервер мог дописать свой коммит с каталогом
fi
git push -q -u origin main
echo "Отправлено в https://github.com/$REPO"

step "6/7 Сайт и домен"
NEED_RUN=0
if [ "$PAGES_READY" = 0 ]; then
  enable_pages || die "не получилось включить GitHub Pages. Включи вручную: https://github.com/$REPO/settings/pages → Source: GitHub Actions"
  NEED_RUN=1
fi
DOMAIN_LIVE=0
if [ -n "$DOMAIN" ]; then
  if dig +short "$DOMAIN" A 2>/dev/null | grep -q '^185\.199\.'; then
    CURRENT=$(gh api "repos/$REPO/pages" -q '.cname // ""' 2>/dev/null || true)
    if [ "$CURRENT" != "$DOMAIN" ]; then
      gh api -X PUT "repos/$REPO/pages" -f cname="$DOMAIN" >/dev/null && echo "Домен $DOMAIN привязан. Сертификат HTTPS GitHub выпустит в течение часа."
    fi
    gh api -X PUT "repos/$REPO/pages" -F https_enforced=true >/dev/null 2>&1 \
      && echo "HTTPS включён" || echo "HTTPS включится, когда GitHub выпустит сертификат. Запусти скрипт ещё раз через час."
    DOMAIN_LIVE=1
  else
    echo "DNS для $DOMAIN ещё не настроен, сайт пока по адресу GitHub. Пропиши записи из docs/SETUP.md (шаг 3) и запусти скрипт ещё раз."
  fi
fi

step "7/7 Выкладка"
if [ "$NEED_RUN" = 1 ]; then
  sleep 3
  gh workflow run deploy.yml --repo "$REPO" --ref main >/dev/null
fi
sleep 6
RUN_ID=$(gh run list --repo "$REPO" --workflow deploy.yml --limit 1 --json databaseId -q '.[0].databaseId' 2>/dev/null || true)
if [ -n "$RUN_ID" ]; then
  gh run watch "$RUN_ID" --repo "$REPO" --exit-status \
    || die "выкладка не прошла. Подробности: gh run view $RUN_ID --repo $REPO --log-failed"
fi

if [ "$DOMAIN_LIVE" = 1 ]; then URL="https://$DOMAIN"; else URL="https://$ORG.github.io/$NAME/"; fi
cat <<EOF

Готово.
  Сайт:         $URL
  Репозиторий:  https://github.com/$REPO
  Claude Code:  /plugin marketplace add $REPO

Дальше: пригласи команду  ./scripts/invite.sh почта@пример.com github-логин ...
EOF
