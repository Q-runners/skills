# Инструкция для агентов в этом репозитории

Это банк скиллов Q-Runners. Каждый скилл лежит в `skills/<имя>/` и состоит из `SKILL.md` и файлов рядом. Сайт https://q-runners.ai и маркетплейс Claude Code собираются из этой папки автоматически.

## Как добавить скилл

Подробная пошаговая инструкция: [skills/q-runners-contribute/SKILL.md](skills/q-runners-contribute/SKILL.md). Коротко:

1. `npm install`
2. Готовая папка или zip: `npm run import -- <путь> --category <id> --author "<автор>"`.
   С нуля: `npm run new -- <имя> --category <id> --author "<автор>" --title "<название>" --description "<описание>"`.
3. `npm run check` до нуля ошибок.
4. `git add skills/<имя> && git commit -m "Скилл <имя>: ..." && git pull --rebase && git push` (или форк и pull request, если нет прав).

## Правила

- Формат `SKILL.md`: в блоке полей только `name`, `description`, `license`, `allowed-tools`, `compatibility` и `metadata`. Всё остальное кладите внутрь `metadata` строками, иначе claude.ai не примет архив.
- `name` совпадает с именем папки: латиница, цифры, дефисы.
- `metadata.author` и `metadata.category` обязательны. Автора не выдумывать, спросить у человека.
- Никаких ключей, токенов, `.env`, персональных данных и внутренних цифр компании: репозиторий публичный. `npm run check` ловит типичные ключи, но не всё.
- Платные и чужие скиллы только с разрешения автора, с указанием `metadata.source`.

## Что генерируется само

Не правьте руками и не коммитьте вместе со скиллом: `.claude-plugin/marketplace.json`, таблица между `<!-- catalog:start -->` и `<!-- catalog:end -->` в `README.md`, папка `dist/`. Их пересобирает GitHub после каждого push в `main` (локально: `npm run build -- --catalog`). Обычный `npm run build` пишет только в `dist/`.

## Устройство

| Путь | Что там |
|---|---|
| `hub.config.json` | имя, домен, репозиторий, список категорий |
| `scripts/lib.mjs` | чтение скиллов и все проверки |
| `scripts/build.mjs` | сборка сайта, маркетплейса и архивов |
| `site/` | дизайн сайта: `style.css`, `track.js` (бегуны), `add.js` (форма), `app.js` (поиск, язык) |
| `templates/skill/` | шаблон нового скилла |
| `.github/workflows/` | проверка pull request и выкладка на GitHub Pages |
| `deploy/vps/` | зеркало банка на своём сервере |
