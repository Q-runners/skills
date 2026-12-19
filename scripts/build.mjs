// npm run build — собирает сайт из skills/ в dist/: каталог, страница на каждый скилл,
// zip-архивы, catalog.json и llms.txt для агентов.
// На GitHub (CI=true) или с флагом --catalog ещё и обновляет файлы в самом репозитории:
//   .claude-plugin/marketplace.json  маркетплейс для Claude Code (/plugin marketplace add)
//   README.md                        таблица скиллов между метками catalog:start / catalog:end
// Локально по умолчанию их не трогаем, чтобы у контрибьюторов не было конфликтов с коммитами CI.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { marked } from 'marked';
import {
  ROOT, SKILLS_DIR, loadConfig, loadSkills, validateAll, printReport,
  assignNumbers, escapeHtml as e, writeIfChanged,
} from './lib.mjs';

const config = loadConfig();
const skills = loadSkills();
const results = validateAll(skills, config);
const { errorCount } = printReport(results);
if (errorCount) {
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
    .replace(/\s?г\.$/, '');
}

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
  return `<div class="cmd"><code>${e(text)}</code><button type="button" class="copy" data-copy="${e(text)}"><span class="copy-label">${t('Копировать', 'Copy')}</span><span class="copy-done">${t('Скопировано', 'Copied')}</span></button></div>`;
}

function bibInner(s) {
  return `<span class="bib-band"><span class="bib-cat">${catLabel(s.category)}</span><span class="bib-event">${e(config.name)}</span></span>
      <span class="bib-no"><span class="vh">№ </span>${s.bib}</span>
      <span class="bib-title">${e(s.title)}</span>
      <span class="bib-text">${e(s.summary)}</span>
      <span class="bib-foot">${e(s.author)}</span>`;
}

function searchText(s) {
  const c = categories.get(s.category);
  return [s.title, s.name, s.summary, s.description, s.author, s.source, ...s.tags, c?.ru, c?.en]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ');
}

function layout({ title, description, rel, body, pagePath = '' }) {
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
<meta name="theme-color" content="#2F3235">
<link rel="icon" href="${rel}assets/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/json" href="${rel}catalog.json" title="Q-Runners catalog">
<link rel="stylesheet" href="${rel}assets/fonts.css">
<link rel="stylesheet" href="${rel}assets/style.css">
<script>try{var l=new URLSearchParams(location.search).get('lang');if(l==='en'||l==='ru')localStorage.setItem('qr-lang',l);else l=localStorage.getItem('qr-lang');if(l==='en'){document.documentElement.dataset.lang='en';document.documentElement.lang='en'}}catch(e){}</script>
</head>
<body>
<a class="skip" href="#main">${t('Перейти к содержимому', 'Skip to content')}</a>
<header class="top wrap">
  <a class="brand" href="${rel || './'}">${e(config.name)} <span>skills</span></a>
  <nav class="nav" aria-label="${e('Разделы')}">
    <a href="${rel || './'}#catalog">${t('Каталог', 'Catalog')}</a>
    <a href="${rel || './'}#contribute">${t('Добавить скилл', 'Contribute')}</a>
    <a href="${repoUrl}">GitHub</a>
    <button type="button" class="lang" data-lang-toggle><span class="t-ru">EN</span><span class="t-en">RU</span></button>
  </nav>
</header>
<main id="main" class="wrap">
${body}
</main>
<footer class="foot wrap">
  <p>${t(
    `${e(config.name)}, ${new Date().getFullYear()}. Каждый скилл принадлежит своему автору, лицензия указана на его странице.`,
    `${e(config.name)}, ${new Date().getFullYear()}. Every skill belongs to its author; the license is listed on its page.`,
  )}</p>
  <p class="foot-links"><a href="${repoUrl}">GitHub</a><a href="${rel}catalog.json">${t('Каталог для агентов', 'Catalog for agents')}</a><a href="${rel}llms.txt">llms.txt</a></p>
</footer>
<p class="vh" aria-live="polite" data-live></p>
<script src="${rel}assets/app.js" defer></script>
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
      (c) => `<button type="button" class="chip" data-filter="${e(c.id)}" aria-pressed="false">${t(e(c.ru), e(c.en))} <span>${counts.get(c.id)}</span></button>`,
    ))
    .join('\n      ');

  const items = byNumberDesc.map((s) => `
    <li class="bib-item" data-cat="${e(s.category)}" data-q="${e(searchText(s))}">
      <a class="bib" href="skill/${s.slug}/">
      ${bibInner(s)}
      </a>
    </li>`).join('');

  const catalog = n
    ? `<div class="filters" role="group" aria-label="Категории">
      ${chips}
    </div>
    <p class="count" data-count></p>
    <ol class="bibs" data-catalog>${items}
    </ol>
    <div class="empty" data-empty hidden>
      <p>${t('Ничего не нашлось. Попробуйте другое слово или', 'Nothing found. Try another word or')} <a href="${repoUrl}/issues/new?template=skill-request.yml">${t('попросите такой скилл', 'request this skill')}</a>.</p>
    </div>`
    : `<div class="empty"><p>${t('Банк пока пуст. Станьте первым, кто добавит скилл.', 'The bank is empty so far. Be the first to add a skill.')} <a href="#contribute">${t('Как добавить', 'How to add one')}</a></p></div>`;

  const body = `
<section class="hero">
  <h1>${t(e(config.tagline.ru), e(config.tagline.en))}</h1>
  <p class="lede">${t(
    'Скиллы, плагины и коннекторы, на которых команда Q-Runners и комьюнити работают каждый день. В Claude Code ставятся одной командой, в claude.ai загружаются архивом.',
    'Skills, plugins and connectors the Q-Runners team and community use every day. One command in Claude Code, one zip in claude.ai.',
  )}</p>
  ${stats ? `<p class="stats">${stats}</p>` : ''}
  <div class="install">
    <h2 class="install-label">${t('Подключить банк в Claude Code', 'Add the bank to Claude Code')}</h2>
    ${cmd(addCmd)}
    ${cmd(installCmd(config.bundle))}
    <p class="install-note">${t(
      'Вторая команда ставит все скиллы сразу. Ставить можно и по одному: команда есть на странице каждого скилла.',
      'The second command installs every skill at once. You can also install them one by one: each skill page has its own command.',
    )}</p>
  </div>
</section>

<section class="catalog" id="catalog" aria-labelledby="catalog-title">
  <div class="catalog-head">
    <h2 id="catalog-title">${t('Каталог', 'Catalog')}</h2>
    ${n ? `<label class="search"><span class="vh">${t('Поиск по скиллам', 'Search skills')}</span><input type="search" data-search autocomplete="off" spellcheck="false" data-ph-ru="Найти скилл: seo, телеграм, презентации" data-ph-en="Find a skill: seo, telegram, slides" placeholder="Найти скилл: seo, телеграм, презентации"></label>` : ''}
  </div>
  ${catalog}
</section>

<section class="contribute" id="contribute" aria-labelledby="contribute-title">
  <h2 id="contribute-title">${t('Как добавить свой скилл', 'Add your skill')}</h2>
  <p class="contribute-lede">${t(
    'Банк растёт за счёт тех, кто им пользуется. Нашли или собрали скилл, который экономит вам час в неделю, положите его сюда. Выберите удобный способ.',
    'The bank grows through the people who use it. Found or built a skill that saves you an hour a week? Put it here. Pick whichever way suits you.',
  )}</p>
  <div class="ways">
    <article class="way">
      <h3>${t('Вы в команде Q-Runners', 'You are on the Q-Runners team')}</h3>
      <p>${t('Вас пригласили в организацию на GitHub, значит можно отправлять сразу в банк. Создайте скилл по шаблону, проверьте и отправьте.', 'You were invited to the GitHub organization, so you can push straight to the bank. Create a skill from the template, check it and push.')}</p>
      <pre><code>git clone ${repoUrl}
cd ${config.repo.split('/')[1]} &amp;&amp; npm install
npm run new -- my-skill
npm run check
git add skills/my-skill
git commit -m "my-skill"
git pull --rebase &amp;&amp; git push</code></pre>
    </article>
    <article class="way">
      <h3>${t('Вы из комьюнити', 'You are from the community')}</h3>
      <p>${t('Сделайте форк репозитория, положите папку со скиллом в skills/ и откройте pull request. Проверка запустится сама, а мы посмотрим и вольём.', 'Fork the repository, put your skill folder into skills/ and open a pull request. Checks run automatically, and we review and merge.')}</p>
      <p><a class="button" href="${repoUrl}/fork">${t('Сделать форк на GitHub', 'Fork on GitHub')}</a></p>
    </article>
    <article class="way">
      <h3>${t('Поручите агенту', 'Hand it to your agent')}</h3>
      <p>${t('Поставьте скилл q-runners-contribute и скажите агенту: «добавь этот скилл в банк Q-Runners». Он оформит папку, проверит её и отправит.', 'Install the q-runners-contribute skill and tell your agent: “add this skill to the Q-Runners bank”. It will format the folder, check it and send it.')}</p>
      ${cmd(installCmd('q-runners-contribute'))}
    </article>
  </div>
</section>`;

  return layout({
    title: `${config.name}: ${config.tagline.ru}`,
    description: `${config.tagline.ru}. Скиллы, плагины и коннекторы для Claude Code и claude.ai от команды и комьюнити ${config.name}.`,
    rel: '',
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
<nav class="crumbs"><a href="${rel}#catalog">${t('Все скиллы', 'All skills')}</a></nav>
<div class="skill-layout">
  <aside class="skill-side">
    <div class="bib bib-lg">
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
    body: `<section class="hero"><h1>${t('Такой страницы нет', 'No such page')}</h1><p class="lede">${t('Возможно, скилл переименовали. Все скиллы есть в каталоге.', 'The skill may have been renamed. Every skill is in the catalog.')}</p><p><a class="button" href="/#catalog">${t('Открыть каталог', 'Open the catalog')}</a></p></section>`,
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
    ['fira-sans', ['400', '400-italic', '500', '700']],
    ['fira-sans-extra-condensed', ['700', '800', '900']],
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
