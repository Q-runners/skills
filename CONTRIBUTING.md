# Как добавить скилл в банк Q-Runners

Скилл банка — это папка `skills/<имя>/` с файлом `SKILL.md` и любыми файлами рядом: скриптами, шаблонами, примерами. Такой же формат понимают Claude Code и claude.ai, поэтому скилл из банка работает у всех без переделок.

## Способ 1. Вы в команде Q-Runners

Вас пригласили в организацию `q-runners` на GitHub, значит можно отправлять сразу в `main`.

```bash
git clone https://github.com/q-runners/skills.git
cd skills && npm install

npm run new -- my-skill        # новый скилл по шаблону, спросит категорию и автора
# или
npm run import -- ~/.claude/skills/my-skill   # принести готовый скилл (папка или zip)

npm run check                  # проверка: поля, имя, ключи в файлах
npm run dev                    # посмотреть карточку на http://localhost:4321

git add skills/my-skill
git commit -m "Скилл my-skill: что делает"
git pull --rebase
git push
```

Коммитьте только папку скилла. Каталог (`README.md`, `.claude-plugin/marketplace.json`) пересобирает сервер, поэтому перед `push` нужен `git pull --rebase`: он подтянет его свежий коммит.

Через 2–3 минуты скилл появится на https://q-runners.ai и в маркетплейсе Claude Code.

## Способ 2. Вы из комьюнити

1. Сделайте форк https://github.com/q-runners/skills.
2. Добавьте папку `skills/<имя>/` (можно прямо в браузере: Add file → Upload files).
3. Откройте pull request. Проверка запустится сама и напишет, если что-то не так.
4. Мы посмотрим и вольём.

## Способ 3. Поручите агенту

```
/plugin marketplace add q-runners/skills
/plugin install q-runners-contribute@q-runners
```

Дальше скажите агенту: «добавь этот скилл в банк Q-Runners» и дайте папку, архив или опишите, что скилл должен делать. Агент оформит, проверит и отправит.

## Формат SKILL.md

```markdown
---
name: youtube-to-seo
description: Turns trending YouTube videos into SEO articles. Use when the user asks to find hot videos on a topic and turn them into blog posts.
license: MIT
metadata:
  title: YouTube в SEO-статьи
  summary: Находит хайповые ролики по теме и превращает их в SEO-статьи.
  author: Имя Фамилия
  author_url: https://t.me/username
  category: seo
  tags: "youtube, seo, статьи"
  source: Компания или автор оригинала
  source_url: https://...
---

# Инструкция для агента
...
```

| Поле | Обязательно | Что писать |
|---|---|---|
| `name` | да | совпадает с именем папки; латиница, цифры, дефисы; без слов claude и anthropic |
| `description` | да | что делает скилл и когда агенту его включать, до 1024 символов. По этому полю агент решает, включать ли скилл |
| `license` | желательно | MIT, если не против, чтобы скилл свободно использовали |
| `metadata.author` | да | кто сделал скилл |
| `metadata.category` | да | одна из: `marketing`, `content`, `seo`, `sales`, `design`, `dev`, `automation`, `research`, `ops`, `hub` |
| `metadata.title` | нет | название для каталога, можно по-русски |
| `metadata.summary` | нет | одна фраза для карточки; если нет, берётся начало `description` |
| `metadata.tags` | нет | строкой через запятую |
| `metadata.source`, `source_url` | если скилл чужой | откуда он и ссылка на оригинал |

Все значения внутри `metadata` пишите строками: так архив примет и claude.ai.

## Правила банка

- **Репозиторий публичный.** Никаких ключей, токенов, паролей, `.env`, персональных данных клиентов и внутренних цифр компании. `npm run check` ловит типичные ключи, но не всё: перечитайте файлы сами.
- **Чужое только с разрешения.** Платные скиллы и скиллы других авторов публикуем, только если автор разрешил. Указывайте `metadata.source`.
- **Скилл должен работать.** Выкладывайте то, чем пользовались сами хотя бы пару раз.
- **Один скилл, одна задача.** Лучше три узких скилла, чем один на всё.

## Что генерируется само

`.claude-plugin/marketplace.json`, таблица скиллов в `README.md` и сайт пересобираются автоматически после каждого push в `main`. Руками их не правьте. Локальный `npm run build` их не трогает, а пересобрать вручную можно командой `npm run build -- --catalog`.
