#!/bin/bash
# Пригласить людей в банк: они смогут отправлять скиллы прямо в main, без pull request.
#   ./scripts/invite.sh ed@example.com roma@example.com some-github-login
# Почта: на неё придёт приглашение, человек войдёт в GitHub или заведёт аккаунт.
# Логин GitHub: приглашение придёт в его аккаунт и на почту аккаунта.
# Нужен gh с правом admin:org:  gh auth refresh -s workflow,admin:org
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -eq 0 ]; then
  sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
fi

REPO=$(node -p "require('./hub.config.json').repo")
ORG="${REPO%%/*}"
TEAM=runners

if ! gh api "orgs/$ORG/teams/$TEAM" >/dev/null 2>&1; then
  gh api -X POST "orgs/$ORG/teams" -f name="$TEAM" -f privacy=closed \
    -f description="Могут отправлять скиллы в банк напрямую" >/dev/null
  echo "Создана команда $TEAM"
fi
TEAM_ID=$(gh api "orgs/$ORG/teams/$TEAM" -q .id)
gh api -X PUT "orgs/$ORG/teams/$TEAM/repos/$REPO" -f permission=push >/dev/null

for who in "$@"; do
  if [[ "$who" == *@* ]]; then
    if gh api -X POST "orgs/$ORG/invitations" -f email="$who" -f role=direct_member -F "team_ids[]=$TEAM_ID" >/dev/null 2>&1; then
      echo "Приглашение отправлено: $who"
    else
      echo "Не получилось: $who (уже приглашён, уже в организации или ошибка в адресе)"
    fi
  else
    if ! USER_ID=$(gh api "users/$who" -q .id 2>/dev/null); then
      echo "Нет такого логина на GitHub: $who"
      continue
    fi
    if gh api -X POST "orgs/$ORG/invitations" -F invitee_id="$USER_ID" -f role=direct_member -F "team_ids[]=$TEAM_ID" >/dev/null 2>&1; then
      echo "Приглашение отправлено: $who"
    elif gh api -X PUT "orgs/$ORG/teams/$TEAM/memberships/$who" >/dev/null 2>&1; then
      echo "Уже в организации, добавлен в команду $TEAM: $who"
    else
      echo "Не получилось: $who"
    fi
  fi
done

echo
echo "Кто принял приглашение, сразу может отправлять скиллы: инструкция в CONTRIBUTING.md"
