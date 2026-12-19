---
name: q-runners-contribute
description: Adds a skill, plugin or reusable prompt to the Q-Runners skill bank on GitHub (q-runners/skills) and publishes it to q-runners.ai. Use when the user says «добавь в банк Q-Runners», «залей скилл в q-runners», «положи это в банк скиллов», «add this to Q-Runners», or hands over a skill folder, a zip or a working prompt that should be shared with the team and community.
license: MIT
metadata:
  title: Добавить скилл в банк Q-Runners
  summary: Агент сам оформляет скилл по правилам банка, проверяет его и отправляет на GitHub. Через пару минут он появляется на q-runners.ai.
  author: Q-Runners
  category: hub
  tags: "github, contribute, skills"
---

# Добавить скилл в банк Q-Runners

Банк живёт в репозитории https://github.com/q-runners/skills, сайт собирается из него сам и публикуется на https://q-runners.ai. Твоя задача: превратить то, что дал человек, в аккуратную папку `skills/<имя>/`, проверить её и отправить.

## 1. Подготовь репозиторий

1. Найди локальную копию: папку с файлом `hub.config.json`, где `"repo": "q-runners/skills"`. Спроси человека, если не уверен.
2. Если копии нет: `git clone https://github.com/q-runners/skills.git && cd skills`.
3. Обнови и поставь зависимости: `git pull --ff-only && npm install`.

## 2. Принеси скилл

Выбери подходящий путь:

- **Готовая папка или zip со SKILL.md**:
  `npm run import -- <путь> --category <id> --author "<автор>"`
- **Скилл с нуля** (человек дал промпт, инструкцию или описал процесс в чате):
  `npm run new -- <имя> --category <id> --author "<автор>" --title "<название>" --description "<описание>"`,
  затем напиши тело `skills/<имя>/SKILL.md`: когда использовать, шаги, пример, ограничения.

Категории перечислены в `hub.config.json` → `categories`. Имя: латиница, цифры и дефисы, без слов «claude» и «anthropic».

## 3. Заполни поля честно

- `metadata.author`: кто сделал скилл. Если не знаешь, **спроси**. Не подставляй имя наугад.
- `metadata.source` и `metadata.source_url`: откуда скилл, если он чужой (компания, автор, ссылка на оригинал).
- `description`: от третьего лица, что делает скилл и когда агенту его включать; до 1024 символов, без угловых скобок. Добавь фразы, которыми люди об этом просят.
- `metadata.summary`: одна фраза для карточки на сайте, человеческим языком.

## 4. Проверь безопасность

Банк публичный. Прежде чем отправлять, убедись:

- в файлах нет ключей, токенов, паролей, ссылок с ключом в адресе, персональных данных клиентов;
- скилл не платный и не чужой без разрешения автора. Если человек купил или скопировал скилл у кого-то, **остановись и спроси**, есть ли разрешение на публикацию;
- внутри нет внутренних данных компании (цифры, имена сотрудников, переписка).

Сомневаешься в чём-то из этого: не отправляй, перечисли человеку, что нашёл.

## 5. Прогони проверку

```bash
npm run check
```

Исправляй, пока не будет «Ошибок: 0». Посмотреть карточку можно через `npm run dev` → http://localhost:4321.

## 6. Отправь

Сначала попробуй напрямую, это сработает у членов организации q-runners:

```bash
git add skills/<имя>
git commit -m "Скилл <имя>: <что делает, коротко>"
git pull --rebase
git push
```

Если `git push` отказал в доступе, отправь через форк и pull request (нужен `gh`):

```bash
gh repo fork --remote --remote-name fork
git switch -c skill/<имя>
git push -u fork skill/<имя>
gh pr create --repo q-runners/skills --fill
```

Коммить только папку скилла. Файлы `.claude-plugin/marketplace.json` и таблицу в `README.md` пересобирает GitHub после отправки, поэтому перед `push` нужен `git pull --rebase`.

## 7. Отчитайся

Сообщи человеку:

- что именно добавлено и в какую категорию;
- ссылку на папку: `https://github.com/q-runners/skills/tree/main/skills/<имя>`;
- ссылку на страницу: `https://q-runners.ai/skill/<имя>/` (появится через 2–3 минуты после отправки) или ссылку на pull request;
- команду установки: `/plugin install <имя>@q-runners`.
