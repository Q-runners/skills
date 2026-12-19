// Q-Runners Skill Hub: язык, копирование команд, поиск и фильтр по категориям.
(() => {
  const root = document.documentElement;
  const live = document.querySelector('[data-live]');
  const lang = () => (root.dataset.lang === 'en' ? 'en' : 'ru');

  const STR = {
    ru: {
      copied: 'Команда скопирована',
      copyFailed: 'Не получилось скопировать, выделите команду вручную',
      found: (shown, total) => `Показано ${shown} из ${total}`,
    },
    en: {
      copied: 'Command copied',
      copyFailed: 'Could not copy, select the command manually',
      found: (shown, total) => `Showing ${shown} of ${total}`,
    },
  };

  const say = (text) => { if (live) live.textContent = text; };

  // ---------- язык ----------
  const listeners = [];
  function applyLang(next) {
    root.dataset.lang = next;
    root.lang = next;
    try { localStorage.setItem('qr-lang', next); } catch (e) { /* приватный режим */ }
    document.querySelectorAll('[data-ph-ru]').forEach((el) => {
      el.placeholder = el.dataset[next === 'en' ? 'phEn' : 'phRu'];
    });
    document.querySelectorAll('option[data-ru]').forEach((el) => {
      el.textContent = el.dataset[next];
    });
    listeners.forEach((fn) => fn());
  }
  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => applyLang(lang() === 'ru' ? 'en' : 'ru'));
  });

  // ---------- копирование команд ----------
  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }

  document.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-copy]');
    if (!btn) return;
    const text = btn.dataset.copy;
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) {
      ok = fallbackCopy(text);
    }
    if (!ok) { say(STR[lang()].copyFailed); return; }
    btn.dataset.state = 'copied';
    say(STR[lang()].copied);
    document.dispatchEvent(new CustomEvent('qr:copied'));
    clearTimeout(btn._timer);
    btn._timer = setTimeout(() => { delete btn.dataset.state; }, 1800);
  });

  // ---------- каталог ----------
  const list = document.querySelector('[data-catalog]');
  if (list) {
    const items = [...list.querySelectorAll('.bib-item:not([data-free])')];
    const free = [...list.querySelectorAll('[data-free]')]; // свободные номера видны, только когда нет фильтра
    const input = document.querySelector('[data-search]');
    const chips = [...document.querySelectorAll('[data-filter]')];
    const empty = document.querySelector('[data-empty]');
    const count = document.querySelector('[data-count]');
    const params = new URLSearchParams(location.search);
    let category = params.get('cat') || '';
    if (!chips.some((c) => c.dataset.filter === category)) category = '';
    if (input) input.value = params.get('q') || '';

    function apply() {
      const words = (input ? input.value : '').toLowerCase().trim().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const item of items) {
        const ok = (!category || item.dataset.cat === category) && words.every((w) => item.dataset.q.includes(w));
        item.hidden = !ok;
        if (ok) shown++;
      }
      chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === category)));
      if (empty) empty.hidden = shown !== 0;
      const filtering = Boolean(category || words.length);
      free.forEach((item) => { item.hidden = filtering; });
      if (count) count.textContent = filtering ? STR[lang()].found(shown, items.length) : '';

      const next = new URLSearchParams();
      if (input && input.value.trim()) next.set('q', input.value.trim());
      if (category) next.set('cat', category);
      const query = next.toString();
      history.replaceState(null, '', query ? `?${query}${location.hash}` : location.pathname + location.hash);
    }

    if (input) input.addEventListener('input', apply);
    chips.forEach((chip) => chip.addEventListener('click', () => { category = chip.dataset.filter; apply(); }));
    listeners.push(apply);

    // «/» сразу ставит курсор в поиск
    document.addEventListener('keydown', (event) => {
      if (event.key !== '/' || !input) return;
      const tag = (event.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || event.target.isContentEditable) return;
      event.preventDefault();
      input.focus();
    });

    apply();
  }

  applyLang(lang());
})();
