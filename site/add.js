// Форма «Добавить скилл»: собирает SKILL.md в браузере и открывает GitHub с готовым файлом.
// Сайт ничего не хранит и никуда, кроме GitHub, данные не отправляет.
(() => {
  const form = document.querySelector('[data-add]');
  if (!form) return;
  const cfg = JSON.parse(document.getElementById('add-data').textContent);
  const en = () => document.documentElement.dataset.lang === 'en';
  const say = (ru, eng) => (en() ? eng : ru);
  const $ = (name) => form.elements[name];
  const value = (name) => $(name).value.trim();
  const NAME = new RegExp(cfg.namePattern);
  const URL_LIMIT = 5500; // длиннее GitHub не открывает, тогда просим вставить текст руками

  // ---------- имя папки из названия ----------
  const MAP = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
  const slugify = (text) => text.toLowerCase()
    .replace(/[а-яё]/g, (ch) => MAP[ch] ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
  let slugTouched = false;
  $('slug').addEventListener('input', () => { slugTouched = $('slug').value !== ''; });
  $('title').addEventListener('input', () => { if (!slugTouched) $('slug').value = slugify($('title').value); });

  // ---------- карточка справа ----------
  const card = document.querySelector('[data-preview]');
  const slots = Object.fromEntries([...card.querySelectorAll('[data-p]')].map((n) => [n.dataset.p, { node: n, blank: [...n.childNodes] }]));
  function preview() {
    for (const name of ['title', 'what', 'author']) {
      const { node, blank } = slots[name];
      if (value(name)) node.textContent = value(name);
      else node.replaceChildren(...blank);
    }
    const c = cfg.categories[$('category').value];
    slots.category.node.textContent = en() ? c.en : c.ru;
    card.setAttribute('style', c.style);
  }
  form.addEventListener('input', preview);
  document.querySelectorAll('[data-lang-toggle]').forEach((b) => b.addEventListener('click', () => setTimeout(preview)));

  // ---------- сборка файла ----------
  const oneLine = (text) => text.replace(/\s+/g, ' ').replace(/[<>]/g, '').trim();
  const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
  const q = (text) => JSON.stringify(text); // строка в двойных кавычках читается и как YAML
  function description() {
    const when = oneLine(value('when'));
    return `${sentence(oneLine(value('what')))} ${sentence(/^(когда|use when|when)/i.test(when) ? `${say('Использовать, ', '')}${when}` : `${say('Когда использовать: ', 'When to use: ')}${when}`)}`;
  }
  function markdown() {
    const body = $('body').value.replace(/\r\n/g, '\n').trim();
    return [
      '---',
      `name: ${value('slug')}`,
      `description: ${q(description())}`,
      'license: MIT',
      'metadata:',
      `  title: ${q(oneLine(value('title')))}`,
      `  summary: ${q(oneLine(value('what')))}`,
      `  author: ${q(oneLine(value('author')))}`,
      `  category: ${value('category')}`,
      '---',
      '',
      /^#\s/.test(body) ? body : `# ${oneLine(value('title'))}\n\n${body}`,
      '',
    ].join('\n');
  }

  // ---------- проверка: те же правила, что у банка ----------
  function problems() {
    const out = {};
    const need = (name, ru, eng) => { if (!value(name)) out[name] = say(ru, eng); };
    need('title', 'Напишите название.', 'Enter a name.');
    need('what', 'Напишите, что делает скилл.', 'Describe what the skill does.');
    need('when', 'Напишите, когда его включать: по этому тексту агент решает, нужен ли скилл.', 'Describe when to use it: the agent decides by this text.');
    need('body', 'Вставьте инструкцию для агента.', 'Paste the instructions for the agent.');
    need('author', 'Укажите автора.', 'Enter the author.');
    const slug = value('slug');
    if (!slug) out.slug = say('Придумайте имя папки.', 'Choose a folder name.');
    else if (!NAME.test(slug)) out.slug = say('Только строчные латинские буквы, цифры и дефисы между ними.', 'Lowercase Latin letters, digits and hyphens between them only.');
    else if (/anthropic|claude/.test(slug)) out.slug = say('Уберите слова claude и anthropic: claude.ai не примет такой скилл.', 'Remove the words claude and anthropic: claude.ai rejects them.');
    else if (cfg.taken.includes(slug)) out.slug = say('Такое имя уже занято, выберите другое.', 'This name is taken, choose another.');
    if (!$('agree').checked) out.agree = say('Подтвердите, что скилл можно публиковать.', 'Confirm that the skill can be published.');
    for (const name of ['title', 'what', 'when', 'body', 'author']) {
      const hit = cfg.secrets.find(([, re]) => new RegExp(re).test($(name).value));
      if (hit) out[name] = say(`Похоже, здесь ${hit[0]}. Уберите его и выпустите новый.`, 'This looks like a secret key. Remove it and issue a new one.');
    }
    if (!out.what && !out.when && description().length > 1024) out.when = say('Слишком длинно, сократите.', 'Too long, shorten it.');
    return out;
  }
  function show(errors) {
    for (const name of ['title', 'what', 'when', 'body', 'category', 'author', 'slug', 'agree']) {
      document.getElementById(`e-${name}`).textContent = errors[name] || '';
      if (errors[name]) $(name).setAttribute('aria-invalid', 'true');
      else $(name).removeAttribute('aria-invalid');
    }
  }
  let tried = false;
  form.addEventListener('input', () => { if (tried) show(problems()); });

  function copy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok && navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
  }

  const sent = document.querySelector('[data-sent]');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    tried = true;
    const errors = problems();
    show(errors);
    const first = ['title', 'what', 'when', 'body', 'category', 'author', 'slug', 'agree'].find((name) => errors[name]);
    if (first) { $(first).focus(); return; }

    const md = markdown();
    const base = `https://github.com/${cfg.repo}/new/${cfg.branch}?filename=${encodeURIComponent(`skills/${value('slug')}/SKILL.md`)}`;
    const full = `${base}&value=${encodeURIComponent(md)}`;
    const fits = full.length <= URL_LIMIT;
    const url = fits ? full : base;

    copy(md); // на случай, если GitHub откроет пустой файл
    sent.querySelector('[data-prefilled]').hidden = !fits;
    sent.querySelector('[data-paste]').hidden = fits;
    sent.querySelector('[data-open]').href = url;
    const save = sent.querySelector('[data-save]');
    if (save.href) URL.revokeObjectURL(save.href);
    save.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    sent.querySelector('[data-copy-md]').onclick = () => copy(md);
    sent.hidden = false;
    window.open(url, '_blank', 'noopener');
    sent.focus();
  });

  preview();
})();
