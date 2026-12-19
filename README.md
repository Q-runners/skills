# Q-Runners Skills

Открытый банк скиллов для AI-агентов: скиллы, плагины и коннекторы, на которых команда Q-Runners и комьюнити работают каждый день.

Каталог с поиском: **https://q-runners.ai**

## Установить

**Claude Code.** Подключите банк как маркетплейс и поставьте всё сразу или по одному:

```
/plugin marketplace add q-runners/skills
/plugin install q-runners-all@q-runners
/plugin install <имя-скилла>@q-runners
```

**claude.ai.** Скачайте архив скилла на его странице на q-runners.ai и загрузите в настройках claude.ai, в разделе Skills.

**Вручную.** Скопируйте папку `skills/<имя>` в `~/.claude/skills/` или в `.claude/skills/` внутри проекта.

**Агентам.** Машиночитаемый каталог: https://q-runners.ai/catalog.json, краткая выжимка: https://q-runners.ai/llms.txt

## Скиллы

<!-- catalog:start -->
| № | Скилл | Что делает | Категория | Автор |
|---|---|---|---|---|
| 001 | [Добавить скилл в банк Q-Runners](skills/q-runners-contribute) | Агент сам оформляет скилл по правилам банка, проверяет его и отправляет на GitHub. Через пару минут он появляется на q-runners.ai. | Про сам банк | Q-Runners |
<!-- catalog:end -->

## Добавить свой скилл

Подробно в [CONTRIBUTING.md](CONTRIBUTING.md):

- **Без кода**: заполните форму на https://q-runners.ai/add/ и подтвердите файл на GitHub.
- **Вы в команде Q-Runners**: `npm run new -- my-skill`, `npm run check`, `git push`.
- **Вы из комьюнити**: форк, папка в `skills/`, pull request.
- **Поручите агенту**: поставьте `q-runners-contribute@q-runners` и скажите «добавь этот скилл в банк Q-Runners».

## English

Q-Runners Skills is an open bank of skills, plugins and connectors for AI agents, built by the Q-Runners team and community. Browse at https://q-runners.ai, or add the bank to Claude Code with `/plugin marketplace add q-runners/skills`. Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Лицензия

Код банка: [MIT](LICENSE). У каждого скилла своя лицензия, она указана в его `SKILL.md` и на странице скилла.
