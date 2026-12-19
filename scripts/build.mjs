// npm run build — собирает сайт из skills/ в dist/: каталог, страница на каждый скилл,
// zip-архивы, catalog.json и llms.txt для агентов.
// На GitHub (CI=true) или с флагом --catalog ещё и обновляет файлы в самом репозитории:
//   .claude-plugin/marketplace.json  маркетплейс для Claude Code (/plugin marketplace add)
//   README.md                        таблица скиллов между метками catalog:start / catalog:end
// Локально по умолчанию их не трогаем, чтобы у контрибьюторов не было конфликтов с коммитами CI.
// Флаг --skip-invalid: скиллы с ошибками не публикуем, остальной сайт собираем. Так чья-то
// опечатка в SKILL.md не останавливает выкладку для всех.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { marked } from 'marked';
import {
  ROOT, SKILLS_DIR, loadConfig, loadSkills, validateAll, printReport,
  assignNumbers, escapeHtml as e, writeIfChanged, SECRET_PATTERNS, NAME_RE,
} from './lib.mjs';

const config = loadConfig();
const results = validateAll(loadSkills(), config);
const { errorCount } = printReport(results);
const skipInvalid = process.argv.includes('--skip-invalid');
const skills = results.filter((r) => !r.errors.length).map((r) => r.skill);
if (errorCount && skipInvalid) {
  for (const { skill, errors } of results) {
    if (errors.length) console.log(`::error file=skills/${skill.slug}/SKILL.md::Скилл не опубликован: ${errors.join('; ').replace(/\s+/g, ' ')}`);
  }
} else if (errorCount) {
  console.error(`\nСборка остановлена: ошибок ${errorCount}. Исправьте и запустите npm run build ещё раз.`);
  process.exit(1);
}

const ordered = assignNumbers(skills);
const byNumberDesc = [...ordered].reverse(); // свежие скиллы первыми
const DIST = path.join(ROOT, 'dist');
const repoUrl = `https://github.com/${config.repo}`;
const siteUrl = config.domain ? `https://${config.domain}` : `https://${config.repo.split('/')[0]}.github.io/${config.repo.split('/')[1]}`;
const categories = new Map(config.categories.map((c) => [c.id, c]));
const addCmd = `/plugin marketplace add ${config.repo}`;
const installCmd = (name) => `/plugin install ${name}@${config.marketplace}`;

// Версия дизайна в адресах стилей и скриптов: после правок браузер не покажет старый кэш
const assetHash = createHash('sha1');
for (const f of fs.readdirSync(path.join(ROOT, 'site')).sort()) assetHash.update(fs.readFileSync(path.join(ROOT, 'site', f)));
const V = assetHash.digest('hex').slice(0, 8);

// ---------- текст на двух языках ----------

const t = (ru, en) => `<span class="t-ru">${ru}</span><span class="t-en">${en ?? ru}</span>`;

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function formatDate(iso, lang) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    .replace(/\s?г\.$/, '')
    .replace(/\s/g, '\u00a0'); // дату не рвём на две строки
}

// Цвет категории и читаемый цвет текста поверх него
const catStyle = (id) => {
  const color = /^#[0-9a-f]{6}$/i.test(categories.get(id)?.color || '') ? categories.get(id).color : '#ffffff';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
  return `--c:${color};--ci:${dark ? '#000' : '#fff'}`;
};

const catLabel = (id) => {
  const c = categories.get(id);
  return c ? t(e(c.ru), e(c.en)) : e(id);
};

// ---------- markdown ----------

let mdBase = { blob: '', raw: '' };

function rewriteHref(href, base) {
  if (!href) return href;
  if (/^(https?:|mailto:|#)/i.test(href)) return href;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return '#'; // javascript:, data: и прочее
  try {
    return new URL(href.replace(/^\.\//, ''), base).href;
  } catch {
    return '#';
  }
}

marked.use({
  gfm: true,
  walkTokens(token) {
    if (token.type === 'link') token.href = rewriteHref(token.href, mdBase.blob);
    if (token.type === 'image') token.href = rewriteHref(token.href, mdBase.raw);
  },
  renderer: {
    // Сырой HTML из SKILL.md показываем как текст: сайт публичный, а писать в банк могут многие.
    html(token) {
      return e(typeof token === 'string' ? token : token.text);
    },
  },
});

function renderMarkdown(skill) {
  mdBase = {
    blob: `${repoUrl}/blob/${config.branch}/skills/${skill.slug}/`,
    raw: `https://raw.githubusercontent.com/${config.repo}/${config.branch}/skills/${skill.slug}/`,
  };
  return marked.parse(skill.body);
}

// ---------- кусочки разметки ----------

function cmd(text) {
  const words = text.split(' ').map((w) => `<span>${e(w)}</span>`).join(' ');
  return `<div class="cmd"><code>${words}</code><button type="button" class="copy" data-copy="${e(text)}"><span class="copy-label">${t('Копировать', 'Copy')}</span><span class="copy-done">${t('Скопировано', 'Copied')}</span></button></div>`;
}

function bibInner(s) {
  return `<span class="bib-band"><span class="bib-cat">${catLabel(s.category)}</span><span class="bib-event">${e(config.name)}</span></span>
      <span class="bib-no"><span class="vh">№ </span>${s.bib}</span>
      <span class="bib-title">${e(s.title).replaceAll(e(config.name), `<span class="nb">${e(config.name)}</span>`)}</span>
      <span class="bib-text">${e(s.summary)}</span>
      <span class="bib-foot">${e(s.author)}</span>`;
}

function searchText(s) {
  const c = categories.get(s.category);
  return [s.title, s.name, s.summary, s.description, s.author, s.source, ...s.tags, c?.ru, c?.en]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ');
}

function footer(rel, cls) {
  return `<footer class="${cls}">
  <p>${t(
    `${e(config.name)}, ${new Date().getFullYear()}. Каждый скилл принадлежит своему автору, лицензия указана на его странице.`,
    `${e(config.name)}, ${new Date().getFullYear()}. Every skill belongs to its author; the license is listed on its page.`,
  )}</p>
  <p class="foot-links"><a href="${repoUrl}">GitHub</a><a href="${rel}catalog.json">${t('Каталог для агентов', 'Catalog for agents')}</a><a href="${rel}llms.txt">llms.txt</a></p>
</footer>`;
}

function layout({ title, description, rel, body, pagePath = '', page = 'inner', scripts = [] }) {
  const canonical = `${siteUrl}/${pagePath}`;
  return `<!doctype html>
<html lang="ru" data-lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)}</title>
<meta name="description" content="${e(description)}">
<link rel="canonical" href="${e(canonical)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(description)}">
<meta property="og:url" content="${e(canonical)}">
<meta property="og:image" content="${siteUrl}/assets/og.png?v=${V}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#2340FF">
<link rel="icon" href="${rel}assets/favicon.svg?v=${V}" type="image/svg+xml">
<link rel="alternate" type="application/json" href="${rel}catalog.json" title="Q-Runners catalog">
<link rel="stylesheet" href="${rel}assets/fonts.css?v=${V}">
<link rel="stylesheet" href="${rel}assets/style.css?v=${V}">
<script>try{var l=new URLSearchParams(location.search).get('lang');if(l==='en'||l==='ru')localStorage.setItem('qr-lang',l);else l=localStorage.getItem('qr-lang');if(l==='en'){document.documentElement.dataset.lang='en';document.documentElement.lang='en'}}catch(e){}</script>
</head>
<body class="page-${page}">
<a class="skip" href="#main">${t('Перейти к содержимому', 'Skip to content')}</a>
<header class="top wrap${page === 'home' ? ' on-grass' : ''}">
  <a class="brand" href="${rel || './'}">${e(config.name)} <span>skills</span></a>
  <nav class="nav" aria-label="${e('Разделы')}">
    <a href="${rel || './'}#catalog">${t('Каталог', 'Catalog')}</a>
    <a href="${rel}add/">${t('Добавить скилл', 'Add a skill')}</a>
    <a class="nav-gh" href="${repoUrl}">GitHub</a>
    <button type="button" class="lang" data-lang-toggle><span class="t-ru">EN</span><span class="t-en">RU</span></button>
  </nav>
</header>
<main id="main">
${body}
</main>
${page === 'home' ? '' : footer(rel, 'foot wrap')}
<p class="vh" aria-live="polite" data-live></p>
<script src="${rel}assets/app.js?v=${V}" defer></script>${scripts.map((f) => `\n<script src="${rel}assets/${f}?v=${V}" defer></script>`).join('')}
</body>
</html>
`;
}

// ---------- главная ----------

function indexPage() {
  const authors = new Set(ordered.map((s) => s.author)).size;
  const n = ordered.length;
  const latest = byNumberDesc[0];
  const stats = n
    ? t(
        `${n} ${plural(n, 'скилл', 'скилла', 'скиллов')} от ${authors} ${plural(authors, 'автора', 'авторов', 'авторов')}. Последний добавлен ${formatDate(latest.added, 'ru')}.`,
        `${n} ${n === 1 ? 'skill' : 'skills'} from ${authors} ${authors === 1 ? 'author' : 'authors'}. Latest added ${formatDate(latest.added, 'en')}.`,
      )
    : '';

  const counts = new Map();
  for (const s of ordered) counts.set(s.category, (counts.get(s.category) || 0) + 1);
  const chips = [`<button type="button" class="chip" data-filter="" aria-pressed="true">${t('Все', 'All')} <span>${n}</span></button>`]
    .concat(config.categories.filter((c) => counts.get(c.id)).map(
      (c) => `<button type="button" class="chip" data-filter="${e(c.id)}" aria-pressed="false" style="${catStyle(c.id)}"><i></i>${t(e(c.ru), e(c.en))} <span>${counts.get(c.id)}</span></button>`,
    ))
    .join('\n      ');

  const items = byNumberDesc.map((s) => `
    <li class="bib-item" data-cat="${e(s.category)}" data-q="${e(searchText(s))}">
      <a class="bib" style="${catStyle(s.category)}" href="skill/${s.slug}/">
      ${bibInner(s)}
      </a>
    </li>`).join('');

  // Свободные номера: пока скиллов мало, заполняют первый ряд, потом остаётся один
  const free = Array.from({ length: Math.max(1, 4 - n) }, (_, i) => `
    <li class="bib-item" data-free>
      <a class="bib bib-free" href="add/">
      <span class="bib-no"><span class="vh">№ </span>${String(n + 1 + i).padStart(3, '0')}</span>
      <span class="bib-title">${t('Номер свободен', 'This number is free')}</span>
      <span class="bib-text">${t('Добавьте свой скилл и займите его.', 'Add your skill and take it.')}</span>
      </a>
    </li>`).join('');

  const runners = JSON.stringify(byNumberDesc.slice(0, 24).map((s) => ({
    n: s.bib, t: s.title, c: catStyle(s.category).slice(4, 11), u: `skill/${s.slug}/`,
  }))).replace(/</g, '\\u003c');

  const catalog = n
    ? `<div class="filters" role="group" aria-label="Категории">
      ${chips}
    </div>
    <p class="count" data-count></p>
    <ol class="bibs" data-catalog>${items}${free}
    </ol>
    <div class="empty" data-empty hidden>
      <p>${t('Ничего не нашлось. Попробуйте другое слово или', 'Nothing found. Try another word or')} <a href="${repoUrl}/issues/new?template=skill-request.yml">${t('попросите такой скилл', 'request this skill')}</a>.</p>
    </div>`
    : `<div class="empty"><p>${t('Банк пока пуст. Станьте первым, кто добавит скилл.', 'The bank is empty so far. Be the first to add a skill.')} <a href="#contribute">${t('Как добавить', 'How to add one')}</a></p></div>`;

  const body = `
<section class="stadium" data-stadium>
  <div class="infield on-grass">
    <h1>${t(e(config.tagline.ru), e(config.tagline.en))}</h1>
    <p class="lede">${t(
      'Скиллы, плагины и коннекторы, на которых команда Q-Runners и комьюнити работают каждый день. В Claude Code ставятся одной командой, в claude.ai загружаются архивом.',
      'Skills, plugins and connectors the Q-Runners team and community use every day. One command in Claude Code, one zip in claude.ai.',
    )}</p>
    <div class="install">
      <h2 class="install-label">${t('Подключить банк в Claude Code', 'Add the bank to Claude Code')}</h2>
      ${cmd(addCmd)}
      ${cmd(installCmd(config.bundle))}
      <p class="install-note">${t('Вторая команда ставит все скиллы сразу.', 'The second command installs every skill at once.')}</p>
    </div>
    <div class="hero-more">
      <a class="button" href="add/">${t('Добавить свой скилл', 'Add your skill')}</a>
      ${stats ? `<p>${stats}</p>` : ''}
    </div>
  </div>
  <div class="start" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<b><span>${i + 1}</span></b>`).join('')}</div>
  <svg class="runners" data-runners aria-hidden="true"></svg>
  <button type="button" class="pause" data-pause aria-pressed="false" hidden><span class="when-running">${t('Остановить бег', 'Pause the run')}</span><span class="when-paused">${t('Продолжить бег', 'Resume the run')}</span></button>
</section>
<script type="application/json" id="runners-data">${runners}</script>

<section class="catalog wrap" id="catalog" aria-labelledby="catalog-title">
  <div class="catalog-head">
    <h2 class="title" id="catalog-title">${t('Каталог', 'Catalog')}</h2>
    ${n ? `<label class="search"><span class="vh">${t('Поиск по скиллам', 'Search skills')}</span><input type="search" data-search autocomplete="off" spellcheck="false" data-ph-ru="Найти скилл: seo, телеграм, презентации" data-ph-en="Find a skill: seo, telegram, slides" placeholder="Найти скилл: seo, телеграм, презентации"></label>` : ''}
  </div>
  ${catalog}
</section>

<section class="homestretch" id="contribute" aria-labelledby="contribute-title">
  <div class="homestretch-in on-grass">
    <h2 class="title" id="contribute-title">${t('Как добавить свой скилл', 'Add your skill')}</h2>
    <p class="contribute-lede">${t(
      'Нашли или собрали скилл, который экономит вам час в неделю? Положите его сюда. Нужен только аккаунт на GitHub.',
      'Found or built a skill that saves you an hour a week? Put it here. All you need is a GitHub account.',
    )}</p>
    <div class="ways">
      <article class="way">
        <h3>${t('Заполнить форму', 'Fill in a form')}</h3>
        <p>${t('Опишите своими словами, что делает скилл, и вставьте инструкцию. Файл соберётся сам, останется подтвердить на GitHub.', 'Describe what the skill does in your own words and paste the instructions. The file is built for you, you confirm it on GitHub.')}</p>
        <p><a class="button" href="add/">${t('Открыть форму', 'Open the form')}</a></p>
      </article>
      <article class="way">
        <h3>${t('Загрузить готовую папку', 'Upload a ready folder')}</h3>
        <p>${t('Если скилл уже лежит папкой с файлом SKILL.md, перетащите её в браузер. Автора и категорию допишите в SKILL.md.', 'If your skill is already a folder with a SKILL.md file, drag it into the browser. Add the author and category to SKILL.md.')}</p>
        <p><a class="button plain" href="${repoUrl}/upload/${config.branch}/skills">${t('Загрузить на GitHub', 'Upload to GitHub')}</a></p>
      </article>
      <article class="way">
        <h3>${t('Поручить агенту', 'Hand it to your agent')}</h3>
        <p>${t('Поставьте этот скилл и скажите агенту: «добавь мой скилл в банк Q-Runners». Он оформит, проверит и отправит.', 'Install this skill and tell your agent: “add my skill to the Q-Runners bank”. It will format, check and send it.')}</p>
        ${cmd(installCmd('q-runners-contribute'))}
      </article>
    </div>
    <details class="for-git">
      <summary>${t('Привычнее через git?', 'Prefer git?')}</summary>
      <pre><code>git clone ${repoUrl}
cd ${config.repo.split('/')[1]} &amp;&amp; npm install
npm run new -- my-skill
npm run check
git add skills/my-skill
git commit -m "my-skill"
git pull --rebase &amp;&amp; git push</code></pre>
    </details>
    ${footer('', 'foot')}
  </div>
</section>`;

  return layout({
    title: `${config.name}: ${config.tagline.ru}`,
    description: `${config.tagline.ru}. Скиллы, плагины и коннекторы для Claude Code и claude.ai от команды и комьюнити ${config.name}.`,
    rel: '',
    page: 'home',
    scripts: ['track.js'],
    body,
  });
}

// ---------- страница скилла ----------

function skillPage(s) {
  const rel = '../../';
  const author = s.authorUrl ? `<a href="${e(s.authorUrl)}">${e(s.author)}</a>` : e(s.author);
  const source = s.source ? (s.sourceUrl ? `<a href="${e(s.sourceUrl)}">${e(s.source)}</a>` : e(s.source)) : '';
  const facts = [
    [t('Автор', 'Author'), author],
    source && [t('Откуда', 'Source'), source],
    [t('Категория', 'Category'), catLabel(s.category)],
    s.tags.length && [t('Теги', 'Tags'), s.tags.map(e).join(', ')],
    [t('Лицензия', 'License'), s.license ? e(s.license) : t('не указана, спросите автора', 'not specified, ask the author')],
    [t('В банке с', 'In the bank since'), t(formatDate(s.added, 'ru'), formatDate(s.added, 'en'))],
  ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('\n        ');

  const folderUrl = `${repoUrl}/tree/${config.branch}/skills/${s.slug}`;
  const files = s.files.map((f) => `<li><a href="${repoUrl}/blob/${config.branch}/skills/${s.slug}/${f.rel.split('/').map(encodeURIComponent).join('/')}">${e(f.rel)}</a></li>`).join('\n          ');

  const body = `
<div class="wrap">
<nav class="crumbs"><a href="${rel}#catalog">${t('Все скиллы', 'All skills')}</a></nav>
<div class="skill-layout">
  <aside class="skill-side">
    <div class="bib bib-lg" style="${catStyle(s.category)}">
      ${bibInner(s)}
    </div>
    <section class="panel" aria-labelledby="install-title">
      <h2 id="install-title">${t('Установить', 'Install')}</h2>
      <h3>Claude Code</h3>
      ${cmd(addCmd)}
      ${cmd(installCmd(s.slug))}
      <h3>claude.ai</h3>
      <p>${t('Скачайте архив и загрузите его в настройках claude.ai, в разделе Skills.', 'Download the zip and upload it in claude.ai settings, under Skills.')}</p>
      <p><a class="button" href="${rel}downloads/${s.slug}.zip" download>${t('Скачать', 'Download')}<span>${e(s.slug)}.zip</span></a></p>
      <h3>${t('Вручную', 'Manually')}</h3>
      <p>${t('Распакуйте архив в ~/.claude/skills/, чтобы скилл работал везде, или в .claude/skills/ внутри проекта.', 'Unzip into ~/.claude/skills/ to use it everywhere, or into .claude/skills/ inside a project.')}</p>
    </section>
    <dl class="facts">
        ${facts}
    </dl>
    <section class="files" aria-labelledby="files-title">
      <h2 id="files-title">${t('Файлы', 'Files')}</h2>
      <ul>
          ${files}
      </ul>
      <p><a href="${folderUrl}">${t('Открыть папку на GitHub', 'Open the folder on GitHub')}</a></p>
    </section>
  </aside>
  <article class="doc">
    <div class="trigger">
      <h2>${t('Когда агент включает этот скилл', 'When the agent uses this skill')}</h2>
      <p>${e(s.description)}</p>
    </div>
    <div class="prose">
${renderMarkdown(s)}
    </div>
  </article>
</div>
</div>`;

  return layout({
    title: `${s.title}: скилл для AI-агента | ${config.name}`,
    description: s.summary,
    rel,
    body,
    pagePath: `skill/${s.slug}/`,
  });
}

function notFoundPage() {
  // 404 GitHub Pages отдаёт с любого адреса, поэтому пути здесь от корня сайта.
  return layout({
    title: `Страница не найдена | ${config.name}`,
    description: config.tagline.ru,
    rel: '/',
    body: `<section class="lost wrap"><h1 class="title">${t('Такой страницы нет', 'No such page')}</h1><p class="lede">${t('Возможно, скилл переименовали. Все скиллы есть в каталоге.', 'The skill may have been renamed. Every skill is in the catalog.')}</p><p><a class="button" href="/#catalog">${t('Открыть каталог', 'Open the catalog')}</a></p></section>`,
  });
}

// ---------- форма «Добавить скилл» ----------

function addPage() {
  const next = String(ordered.length + 1).padStart(3, '0');
  const field = (id, label, hint, control) => `
      <div class="field">
        <label for="f-${id}">${label}</label>
        ${hint ? `<p class="hint" id="h-${id}">${hint}</p>` : ''}
        ${control}
        <p class="error" id="e-${id}" role="alert"></p>
      </div>`;
  const attrs = (id, hint = true) => `id="f-${id}" name="${id}" aria-describedby="${hint ? `h-${id} ` : ''}e-${id}"`;
  const data = JSON.stringify({
    repo: config.repo,
    branch: config.branch,
    taken: [...loadSkills().map((s) => s.slug), config.bundle, config.marketplace],
    namePattern: NAME_RE.source,
    secrets: SECRET_PATTERNS.map(([label, re]) => [label, re.source]),
    categories: Object.fromEntries(config.categories.map((c) => [c.id, { ru: c.ru, en: c.en, style: catStyle(c.id) }])),
  }).replace(/</g, '\\u003c');
  const first = config.categories[0];

  const body = `
<div class="wrap">
<header class="add-head">
  <h1 class="title">${t(`Номер ${next} ждёт ваш скилл`, `Number ${next} is waiting for your skill`)}</h1>
  <p class="lede">${t('Заполните форму, и файл скилла соберётся сам. Потом подтвердите его на GitHub. Ничего устанавливать не нужно, только войти в свой аккаунт.', 'Fill in the form and the skill file is built for you. Then confirm it on GitHub. Nothing to install, just sign in to your account.')}</p>
</header>
<div class="add-layout">
  <form class="sheet" data-add novalidate>
    ${field('title', t('Название', 'Name'), t('Как скилл будет называться в каталоге.', 'How the skill is called in the catalog.'), `<input ${attrs('title')} type="text" maxlength="80" autocomplete="off">`)}
    ${field('what', t('Что он делает', 'What it does'), t('Одна-две фразы для карточки.', 'One or two sentences for the card.'), `<textarea ${attrs('what')} rows="2" maxlength="300"></textarea>`)}
    ${field('when', t('Когда агенту его включать', 'When the agent should use it'), t('Ситуации и фразы, которыми об этом просят. Например: когда просят разобрать звонок, «проверь созвон».', 'Situations and the phrases people use. For example: when someone asks to review a call, “check this meeting”.'), `<textarea ${attrs('when')} rows="2" maxlength="600"></textarea>`)}
    ${field('body', t('Инструкция для агента', 'Instructions for the agent'), t('Промпт или шаги, как будто объясняете новому коллеге. Можно с примерами.', 'A prompt or steps, as if you were explaining it to a new colleague. Examples help.'), `<textarea ${attrs('body')} class="tall" rows="10" spellcheck="false"></textarea>`)}
    <div class="two">
    ${field('category', t('Категория', 'Category'), '', `<select ${attrs('category', false)}>${config.categories.map((c) => `<option value="${e(c.id)}" data-ru="${e(c.ru)}" data-en="${e(c.en)}">${e(c.ru)}</option>`).join('')}</select>`)}
    ${field('author', t('Автор', 'Author'), '', `<input ${attrs('author', false)} type="text" maxlength="80" autocomplete="name">`)}
    </div>
    ${field('slug', t('Имя папки', 'Folder name'), t('Латиница, цифры и дефисы. Заполняется само из названия, можно поправить.', 'Latin letters, digits and hyphens. Filled in from the name, you can change it.'), `<input ${attrs('slug')} type="text" maxlength="64" autocomplete="off" autocapitalize="off" spellcheck="false">`)}
    <div class="field agree">
      <input type="checkbox" id="f-agree" name="agree" aria-describedby="e-agree">
      <label for="f-agree">${t('Скилл мой, или автор разрешил его публиковать. Внутри нет паролей, ключей и чужих личных данных: банк открыт для всех.', 'The skill is mine, or its author allowed me to publish it. It contains no passwords, keys or personal data: the bank is public.')}</label>
      <p class="error" id="e-agree" role="alert"></p>
    </div>
    <button class="button" type="submit">${t('Отправить на GitHub', 'Send to GitHub')}</button>
    <div class="sent" data-sent hidden tabindex="-1">
      <h2>${t('Остался один шаг на GitHub', 'One step left on GitHub')}</h2>
      <ol>
        <li data-prefilled>${t('Файл скилла открылся в новой вкладке. Если попросят, войдите в аккаунт.', 'The skill file opened in a new tab. Sign in if asked.')}</li>
        <li data-paste>${t('В новой вкладке открылся пустой файл. Вставьте в него текст: он уже скопирован.', 'An empty file opened in a new tab. Paste the text into it: it is already copied.')}</li>
        <li>${t('Нажмите зелёную кнопку Commit changes. Если её нет, GitHub предложит Fork this repository, а затем Propose changes: соглашайтесь.', 'Press the green Commit changes button. If it is not there, GitHub offers Fork this repository and then Propose changes: accept both.')}</li>
        <li>${t('Участникам команды больше ничего не нужно: скилл появится на сайте через пару минут. Заявки остальных мы сначала смотрим.', 'Team members are done: the skill appears on the site in a couple of minutes. We review everyone else’s requests first.')}</li>
      </ol>
      <div class="sent-actions">
        <a class="button" data-open target="_blank" rel="noopener">${t('Открыть GitHub ещё раз', 'Open GitHub again')}</a>
        <button type="button" class="button plain" data-copy-md>${t('Скопировать текст', 'Copy the text')}</button>
        <a class="button plain" data-save download="SKILL.md">${t('Скачать SKILL.md', 'Download SKILL.md')}</a>
      </div>
    </div>
  </form>
  <aside class="add-side" aria-label="Карточка">
    <div class="bib" data-preview style="${catStyle(first.id)}">
      <span class="bib-band"><span class="bib-cat" data-p="category">${catLabel(first.id)}</span><span class="bib-event">${e(config.name)}</span></span>
      <span class="bib-no"><span class="vh">№ </span>${next}</span>
      <span class="bib-title" data-p="title">${t('Название скилла', 'Skill name')}</span>
      <span class="bib-text" data-p="what">${t('Здесь будет видно, что он делает.', 'What it does will show up here.')}</span>
      <span class="bib-foot" data-p="author">${t('Автор', 'Author')}</span>
    </div>
    <p>${t('Так скилл будет выглядеть в каталоге.', 'This is how it will look in the catalog.')}</p>
  </aside>
</div>
</div>
<script type="application/json" id="add-data">${data}</script>`;

  return layout({
    title: `Добавить скилл | ${config.name}`,
    description: 'Заполните форму, и файл скилла соберётся сам. Останется подтвердить его на GitHub.',
    rel: '../',
    pagePath: 'add/',
    scripts: ['add.js'],
    body,
  });
}

// ---------- маркетплейс Claude Code ----------

function marketplaceJson() {
  const plugins = [
    {
      name: config.bundle,
      description: `Every ${config.name} skill in one plugin (${ordered.length} total)`,
      source: './',
      strict: false,
      skills: ordered.map((s) => `./skills/${s.slug}`),
    },
    ...ordered.map((s) => ({
      name: s.slug,
      description: s.summary,
      source: './',
      strict: false,
      skills: [`./skills/${s.slug}`],
      author: { name: s.author },
      category: s.category,
      ...(s.tags.length ? { keywords: s.tags } : {}),
      homepage: `${siteUrl}/skill/${s.slug}/`,
    })),
  ];
  return JSON.stringify({
    name: config.marketplace,
    owner: { name: config.owner },
    metadata: { description: `${config.tagline.en}. ${siteUrl}` },
    plugins,
  }, null, 2) + '\n';
}

// ---------- README ----------

function readmeTable() {
  if (!ordered.length) return '_Пока пусто. Добавьте первый скилл: [CONTRIBUTING.md](CONTRIBUTING.md)._';
  const cell = (v) => String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const rows = ordered.map((s) => {
    const c = categories.get(s.category);
    return `| ${s.bib} | [${cell(s.title)}](skills/${s.slug}) | ${cell(s.summary)} | ${cell(c ? c.ru : s.category)} | ${cell(s.author)} |`;
  });
  return ['| № | Скилл | Что делает | Категория | Автор |', '|---|---|---|---|---|', ...rows].join('\n');
}

function updateReadme() {
  const file = path.join(ROOT, 'README.md');
  if (!fs.existsSync(file)) return false;
  const text = fs.readFileSync(file, 'utf8');
  const re = /(<!-- catalog:start -->)[\s\S]*?(<!-- catalog:end -->)/;
  if (!re.test(text)) return false;
  return writeIfChanged(file, text.replace(re, `$1\n${readmeTable()}\n$2`));
}

// ---------- шрифты: копируем из @fontsource только кириллицу и латиницу ----------

function buildFonts(outDir) {
  const wanted = [
    ['fira-sans', ['400', '400-italic', '500', '600', '700']],
    ['fira-sans-extra-condensed', ['700-italic', '800', '900', '900-italic']],
    ['fira-code', ['400', '500']],
  ];
  const keep = /-(latin|latin-ext|cyrillic|cyrillic-ext)-\d{3}-(normal|italic)\b/;
  const fontsDir = path.join(outDir, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  let css = '';
  for (const [pkg, weights] of wanted) {
    const pkgDir = path.join(ROOT, 'node_modules', '@fontsource', pkg);
    for (const w of weights) {
      const src = fs.readFileSync(path.join(pkgDir, `${w}.css`), 'utf8');
      for (const chunk of src.split(/(?=\/\* )/)) {
        const head = chunk.match(/^\/\* ([^*]+) \*\//);
        if (!head || !keep.test(head[1])) continue;
        const block = chunk
          .replace(/,\s*url\(\.\/files\/[^)]+\.woff\)\s*format\('woff'\)/g, '')
          .replace(/url\(\.\/files\/([^)]+\.woff2)\)/g, (_, f) => {
            fs.copyFileSync(path.join(pkgDir, 'files', f), path.join(fontsDir, f));
            return `url(fonts/${f})`;
          });
        css += block.trim() + '\n\n';
      }
    }
  }
  fs.writeFileSync(path.join(outDir, 'fonts.css'), css);
}

// ---------- сборка ----------

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });
fs.cpSync(path.join(ROOT, 'site'), path.join(DIST, 'assets'), { recursive: true });
buildFonts(path.join(DIST, 'assets'));

fs.writeFileSync(path.join(DIST, 'index.html'), indexPage());
fs.writeFileSync(path.join(DIST, '404.html'), notFoundPage());
fs.mkdirSync(path.join(DIST, 'add'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'add', 'index.html'), addPage());
for (const s of ordered) {
  const dir = path.join(DIST, 'skill', s.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), skillPage(s));
}

// zip-архивы для claude.ai и ручной установки: внутри папка скилла целиком
const downloads = path.join(DIST, 'downloads');
fs.mkdirSync(downloads, { recursive: true });
let zipped = 0;
for (const s of ordered) {
  try {
    execFileSync('zip', ['-q', '-r', '-X', path.join(downloads, `${s.slug}.zip`), s.slug, '-x', '*.DS_Store', '-x', '*/__pycache__/*'], { cwd: SKILLS_DIR, stdio: ['ignore', 'ignore', 'pipe'] });
    zipped++;
  } catch (err) {
    console.warn(`Не удалось собрать архив ${s.slug}.zip: ${err.message.split('\n')[0]}`);
  }
}

const catalog = {
  name: config.name,
  description: config.tagline.en,
  site: siteUrl,
  repo: repoUrl,
  generated: new Date().toISOString(),
  install: { claude_code: [addCmd, installCmd(config.bundle)] },
  skills: byNumberDesc.map((s) => ({
    number: s.number,
    name: s.slug,
    title: s.title,
    summary: s.summary,
    description: s.description,
    category: s.category,
    tags: s.tags,
    author: s.author,
    ...(s.authorUrl ? { author_url: s.authorUrl } : {}),
    ...(s.source ? { source: s.source } : {}),
    ...(s.license ? { license: s.license } : {}),
    added: s.added,
    page: `${siteUrl}/skill/${s.slug}/`,
    download: `${siteUrl}/downloads/${s.slug}.zip`,
    github: `${repoUrl}/tree/${config.branch}/skills/${s.slug}`,
    install: installCmd(s.slug),
  })),
};
fs.writeFileSync(path.join(DIST, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');

fs.writeFileSync(path.join(DIST, 'llms.txt'), [
  `# ${config.name} Skill Hub`,
  '',
  `> ${config.tagline.en}. Open-source skills, plugins and connectors for Claude Code, claude.ai and other agents, maintained by the ${config.name} team and community.`,
  '',
  `Add to Claude Code: \`${addCmd}\`, then \`${installCmd('<skill-name>')}\`.`,
  `Machine-readable catalog: ${siteUrl}/catalog.json`,
  `Source: ${repoUrl}`,
  '',
  '## Skills',
  '',
  ...byNumberDesc.map((s) => `- [${s.title}](${siteUrl}/skill/${s.slug}/): ${s.summary}`),
  '',
].join('\n'));

fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${siteUrl}/</loc></url>
  <url><loc>${siteUrl}/add/</loc></url>
${ordered.map((s) => `  <url><loc>${siteUrl}/skill/${s.slug}/</loc><lastmod>${s.added.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>
`);
fs.writeFileSync(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`);
if (config.domain) fs.writeFileSync(path.join(DIST, 'CNAME'), `${config.domain}\n`);
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

const writeCatalog = Boolean(process.env.CI) || process.argv.includes('--catalog');
const marketplaceChanged = writeCatalog && writeIfChanged(path.join(ROOT, '.claude-plugin', 'marketplace.json'), marketplaceJson());
const readmeChanged = writeCatalog && updateReadme();

console.log(`\nГотово: ${ordered.length} ${plural(ordered.length, 'скилл', 'скилла', 'скиллов')}, архивов ${zipped}. Сайт в dist/.`);
if (marketplaceChanged) console.log('Обновлён .claude-plugin/marketplace.json');
if (readmeChanged) console.log('Обновлена таблица скиллов в README.md');
