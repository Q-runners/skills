// Бегуны на дорожке первого экрана. Каждый бегун — скилл из банка: цвет майки = категория,
// по клику открывается страница скилла. Вид сверху, а тень на дорожке — силуэт бегуна сбоку.
//
// Что можно крутить: SPEED (скорость), SUN (куда падает тень), SKIN/HAIR (внешность).
(() => {
  const stadium = document.querySelector('[data-stadium]');
  const svg = document.querySelector('[data-runners]');
  const source = document.getElementById('runners-data');
  if (!stadium || !svg || !source) return;

  const SPEED = 118; // пикселей в секунду
  const SUN = { x: 0.86, y: 0.62 }; // единичный вектор тени: вправо и вниз
  const SHADOW = 1.35; // длина тени относительно роста
  const SKIN = ['#f0bf95', '#8a5636', '#ffd9b8', '#c98a5c', '#5d3822'];
  const HAIR = ['#2a1a12', '#0f0c0b', '#d9a441', '#6b3b1f', '#111'];
  const LANE_ORDER = [3, 5, 1, 6, 2, 7, 4, 0]; // чтобы первые бегуны не теснились рядом

  const NS = 'http://www.w3.org/2000/svg';
  const el = (name, attrs, parent) => {
    const node = document.createElementNS(NS, name);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  };

  const skills = JSON.parse(source.textContent);
  const infield = stadium.querySelector('.infield');
  const marks = [...stadium.querySelectorAll('.start b')];
  const shadows = el('g', { fill: 'none', stroke: '#0a1a94', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: '0.62' }, svg);
  const bodies = el('g', {}, svg);

  // ---------- дорожка: прямая снизу, поворот, прямая справа вверх ----------
  let geo = null;
  function measure() {
    const box = stadium.getBoundingClientRect();
    const field = infield.getBoundingClientRect();
    const lane = marks[0].getBoundingClientRect().height;
    const lanes = marks.filter((m) => m.offsetParent !== null && m.getBoundingClientRect().height > 0).length || 4;
    const bend = parseFloat(getComputedStyle(infield).borderBottomRightRadius) || 0;
    const right = field.right - box.left;
    const bottom = field.bottom - box.top;
    geo = { lane, lanes, bend, right, bottom, cx: right - bend, cy: bottom - bend, pad: 130, width: box.width };
    geo.scale = Math.max(0.78, (lane / 30) * 1.36);
  }

  function laneLength(i) {
    const r = geo.bend + (i + 0.5) * geo.lane;
    return { r, a: geo.cx + geo.pad, b: (r * Math.PI) / 2, c: geo.cy + geo.pad };
  }

  // точка и направление бега на расстоянии d от начала дорожки
  function at(i, d) {
    const { r, a, b } = laneLength(i);
    const off = (i + 0.5) * geo.lane;
    if (d < a) return { x: d - geo.pad, y: geo.bottom + off, hx: 1, hy: 0 };
    if (d < a + b) {
      const t = (d - a) / r;
      return { x: geo.cx + r * Math.sin(t), y: geo.cy + r * Math.cos(t), hx: Math.cos(t), hy: -Math.sin(t) };
    }
    return { x: geo.right + off, y: geo.cy - (d - a - b), hx: 0, hy: -1 };
  }

  // ---------- бегун ----------
  function makeRunner(skill, index) {
    const shadow = el('g', {}, shadows);
    const parts = {
      legA: el('path', { 'stroke-width': 6 }, shadow),
      legB: el('path', { 'stroke-width': 6 }, shadow),
      armA: el('path', { 'stroke-width': 4.6 }, shadow),
      armB: el('path', { 'stroke-width': 4.6 }, shadow),
    };
    el('path', { d: 'M0-30L5-48', 'stroke-width': 11 }, shadow);
    el('circle', { cx: 9, cy: -59, r: 6, fill: '#0a1a94', stroke: 'none' }, shadow);

    const link = el('a', { href: skill.u, tabindex: '-1' }, bodies);
    const skin = SKIN[index % SKIN.length];
    const body = el('g', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, link);
    const top = {
      legA: el('path', { stroke: skin, 'stroke-width': 5.4 }, body),
      legB: el('path', { stroke: skin, 'stroke-width': 5.4 }, body),
      shoeA: el('ellipse', { rx: 5.2, ry: 2.9, cy: -4.6, fill: '#fff' }, body),
      shoeB: el('ellipse', { rx: 5.2, ry: 2.9, cy: 4.6, fill: '#fff' }, body),
      armA: null,
      armB: null,
    };
    el('ellipse', { cx: -2, rx: 7, ry: 8.6, fill: '#0b0b12' }, body);
    top.armA = el('path', { stroke: skin, 'stroke-width': 4.8 }, body);
    top.armB = el('path', { stroke: skin, 'stroke-width': 4.8 }, body);
    el('ellipse', { rx: 7.6, ry: 12.4, fill: skill.c }, body);
    el('rect', { x: -7.4, y: -5, width: 4.6, height: 10, rx: 0.8, fill: '#fff' }, body);
    el('circle', { cx: 3.2, r: 6.1, fill: HAIR[(index * 2 + 1) % HAIR.length] }, body);
    el('path', { d: 'M8.2-2.6Q9.9 0 8.2 2.6', stroke: skin, 'stroke-width': 2.2 }, body);

    el('circle', { r: 30, fill: 'transparent' }, link);
    const tag = el('g', {}, link);
    const full = el('rect', { class: 'tag-box tag-full', y: -13, height: 26, rx: 3 }, tag);
    el('rect', { class: 'tag-box', x: -17, y: -11, width: 34, height: 22, rx: 3 }, tag);
    const no = el('text', { class: 'tag-no', y: 5.6, 'text-anchor': 'middle' }, tag);
    no.textContent = skill.n;
    const title = el('text', { class: 'tag-title', y: 5 }, tag);
    title.textContent = skill.t;
    link.addEventListener('pointerenter', () => { held = true; layoutTag(runner, true); });
    link.addEventListener('pointerleave', () => { held = false; });

    const runner = { skill, shadow, parts, body, top, link, tag, full, title, lane: 0, d: 0, phase: index * 1.7 };
    return runner;
  }

  function layoutTag(r, measureText) {
    if (!measureText) return;
    const w = r.title.getComputedTextLength() + 26;
    const toLeft = r.x > geo.width * 0.5;
    r.title.setAttribute('x', toLeft ? -24 : 24);
    r.title.setAttribute('text-anchor', toLeft ? 'end' : 'start');
    r.full.setAttribute('x', toLeft ? -17 - w : -17);
    r.full.setAttribute('width', w + 34);
    bodies.appendChild(r.link); // поднять над соседями
  }

  // Колено и бедро: p — фаза шага, результат в координатах вида сбоку (вверх = минус y)
  function leg(p) {
    const thigh = 0.16 + 0.72 * Math.sin(p);
    const knee = 0.25 + 1.45 * Math.max(0, Math.cos(p));
    const kx = 15 * Math.sin(thigh);
    const ky = -30 + 15 * Math.cos(thigh);
    return { kx, ky, fx: kx + 16 * Math.sin(thigh - knee), fy: ky + 16 * Math.cos(thigh - knee) };
  }
  function arm(p) {
    const upper = -0.1 - 0.75 * Math.sin(p);
    const ex = 5 + 10.5 * Math.sin(upper);
    const ey = -47 + 10.5 * Math.cos(upper);
    return { ex, ey, hx: ex + 10.5 * Math.sin(upper + 1.5), hy: ey + 10.5 * Math.cos(upper + 1.5) };
  }
  const f = (n) => n.toFixed(1);

  function draw(r) {
    const { x, y, hx, hy } = at(r.lane, r.d);
    r.x = x;
    const k = geo.scale;
    const a = leg(r.phase);
    const b = leg(r.phase + Math.PI);
    const aa = arm(r.phase);
    const ab = arm(r.phase + Math.PI);

    r.parts.legA.setAttribute('d', `M0-30L${f(a.kx)} ${f(a.ky)}L${f(a.fx)} ${f(a.fy)}`);
    r.parts.legB.setAttribute('d', `M0-30L${f(b.kx)} ${f(b.ky)}L${f(b.fx)} ${f(b.fy)}`);
    r.parts.armA.setAttribute('d', `M5-47L${f(aa.ex)} ${f(aa.ey)}L${f(aa.hx)} ${f(aa.hy)}`);
    r.parts.armB.setAttribute('d', `M5-47L${f(ab.ex)} ${f(ab.ey)}L${f(ab.hx)} ${f(ab.hy)}`);
    // вид сбоку «кладём» на землю: вперёд — по ходу бега, вверх — от солнца
    r.shadow.setAttribute('transform', `matrix(${f(hx * k * 10) / 10} ${f(hy * k * 10) / 10} ${f(-SUN.x * SHADOW * k * 10) / 10} ${f(-SUN.y * SHADOW * k * 10) / 10} ${f(x)} ${f(y)})`);

    r.top.legA.setAttribute('d', `M-2-4.4L${f(a.fx)}-4.6`);
    r.top.legB.setAttribute('d', `M-2 4.4L${f(b.fx)} 4.6`);
    r.top.shoeA.setAttribute('cx', f(a.fx + 1.5));
    r.top.shoeB.setAttribute('cx', f(b.fx + 1.5));
    r.top.armA.setAttribute('d', `M0-11L${f((aa.ex - 5) * 1.1)}-14.4L${f(aa.hx - 3)}-10.5`);
    r.top.armB.setAttribute('d', `M0 11L${f((ab.ex - 5) * 1.1)} 14.4L${f(ab.hx - 3)} 10.5`);
    r.body.setAttribute('transform', `translate(${f(x)} ${f(y)}) rotate(${f((Math.atan2(hy, hx) * 180) / Math.PI)}) scale(${k.toFixed(2)})`);
    r.link.querySelector('circle[fill="transparent"]').setAttribute('transform', `translate(${f(x)} ${f(y)})`);
    r.tag.setAttribute('transform', `translate(${f(x - SUN.x * (16 + 18 * k))} ${f(y - SUN.y * (16 + 18 * k))})${k < 1 ? ' scale(.82)' : ''}`);
  }

  // ---------- расстановка ----------
  let runners = [];
  let held = false;
  function place() {
    measure();
    const limit = geo.lanes * (geo.lanes > 4 ? 3 : 2);
    const shown = skills.slice(0, limit);
    while (runners.length < shown.length) runners.push(makeRunner(shown[runners.length], runners.length));
    while (runners.length > shown.length) {
      const extra = runners.pop();
      extra.shadow.remove();
      extra.link.remove();
    }
    const order = LANE_ORDER.filter((i) => i < geo.lanes);
    const perLane = new Map();
    runners.forEach((r, i) => {
      r.lane = order[i % order.length];
      r.slot = perLane.get(r.lane) || 0;
      perLane.set(r.lane, r.slot + 1);
    });
    runners.forEach((r, i) => {
      const { a, b, c } = laneLength(r.lane);
      r.total = a + b + c;
      const start = 0.66 - 0.11 * (i % order.length); // первый бегун уже выходит из поворота
      const wanted = (start + r.slot / perLane.get(r.lane) + 1) % 1;
      r.d = (r.share ?? wanted) * r.total;
      r.pace = 1 - 0.05 * (r.lane % 3);
      draw(r);
    });
  }

  // ---------- движение ----------
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const button = document.querySelector('[data-pause]');
  let paused = reduced.matches;
  let visible = true;
  let boost = 1;
  let gait = 1; // 0 — стоят, 1 — бегут: останавливаемся и разгоняемся плавно
  let last = 0;
  let frame = 0;

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    gait += ((paused || held ? 0 : 1) - gait) * Math.min(1, dt * 9);
    boost += (1 - boost) * Math.min(1, dt * 1.1);
    for (const r of runners) {
      const step = SPEED * Math.max(0.75, geo.scale * 0.9) * r.pace * gait * boost * dt;
      r.d = (r.d + step) % r.total;
      r.share = r.d / r.total;
      r.phase += step / (11.5 * geo.scale);
      draw(r);
    }
    if (visible && !(paused && gait < 0.01)) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (frame || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function setPaused(next) {
    paused = next;
    if (button) button.setAttribute('aria-pressed', String(paused));
    wake();
  }
  if (button && skills.length) {
    button.hidden = false;
    button.addEventListener('click', () => setPaused(!paused));
  }

  // скопировали команду установки — все ускоряются
  document.addEventListener('qr:copied', () => { if (!paused) boost = 3.2; });

  place();
  if (paused) gait = 0;
  setPaused(paused);
  if ('ResizeObserver' in window) new ResizeObserver(() => place()).observe(stadium);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(stadium);
  }
})();
