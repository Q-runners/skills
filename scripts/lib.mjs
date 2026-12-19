// Общая логика банка: чтение скиллов из skills/, разбор SKILL.md и проверки.
// Используется в validate.mjs, build.mjs, new-skill.mjs и import-skill.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SKILLS_DIR = path.join(ROOT, 'skills');

export function loadConfig() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'hub.config.json'), 'utf8'));
}

// ---------- разбор SKILL.md ----------

const FM_RE = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

export function splitFrontmatter(text) {
  const m = text.match(FM_RE);
  if (!m) return { raw: null, body: text };
  return { raw: m[1], body: text.slice(m[0].length) };
}

const IGNORED = new Set(['.DS_Store', 'node_modules', '.git', '__pycache__', '.venv', 'Thumbs.db']);

export function listFiles(dir, base = dir) {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (IGNORED.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) {
      out.push({ rel: path.relative(base, full).split(path.sep).join('/'), size: fs.statSync(full).size, full });
    }
  }
  return out;
}

export function toList(value) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((v) => v.trim()).filter(Boolean);
  return [];
}

function str(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

export function humanize(slug) {
  const text = slug.replace(/[-_]+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Короткая подпись для карточки: первое предложение описания, не длиннее ~180 символов.
export function shortText(text, max = 180) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const sentence = clean.match(/^(.+?[.!?])(\s|$)/);
  const first = sentence && sentence[1].length >= 40 ? sentence[1] : clean;
  if (first.length <= max) return first;
  const cut = first.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,;:\s]+$/, '') + '…';
}

export function loadSkill(slug) {
  const dir = path.join(SKILLS_DIR, slug);
  const file = path.join(dir, 'SKILL.md');
  const skill = { slug, dir, file, exists: fs.existsSync(file), fm: {}, meta: {}, body: '', parseError: null, files: [] };
  skill.files = listFiles(dir);
  if (!skill.exists) return skill;

  const text = fs.readFileSync(file, 'utf8');
  const { raw, body } = splitFrontmatter(text);
  skill.body = body;
  skill.hasFrontmatter = raw !== null;
  if (raw !== null) {
    try {
      skill.fm = YAML.parse(raw) ?? {};
    } catch (err) {
      skill.parseError = err.message.split('\n')[0];
    }
    if (typeof skill.fm !== 'object' || Array.isArray(skill.fm)) {
      skill.parseError ??= 'фронтматтер должен быть набором полей';
      skill.fm = {};
    }
  }
  const meta = skill.fm.metadata && typeof skill.fm.metadata === 'object' && !Array.isArray(skill.fm.metadata) ? skill.fm.metadata : {};
  skill.meta = meta;
  skill.name = str(skill.fm.name);
  skill.description = str(skill.fm.description);
  skill.title = str(meta.title) || humanize(skill.name || slug);
  skill.summary = str(meta.summary) || shortText(skill.description);
  skill.author = str(meta.author);
  skill.authorUrl = str(meta.author_url);
  skill.category = str(meta.category);
  skill.tags = toList(meta.tags);
  skill.source = str(meta.source);
  skill.sourceUrl = str(meta.source_url);
  skill.license = str(skill.fm.license);
  skill.addedMeta = str(meta.added);
  return skill;
}

export function loadSkills() {
  if (!fs.existsSync(SKILLS_DIR)) return [];
  return fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('_'))
    .map((d) => d.name)
    .sort()
    .map(loadSkill);
}

// ---------- проверки ----------

export const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ALLOWED_TOP = new Set(['name', 'description', 'license', 'allowed-tools', 'metadata', 'compatibility']);
// Ключи, которые понимает Claude Code, но не загрузка в claude.ai: оставляем, но предупреждаем.
const CLAUDE_CODE_TOP = new Set(['model', 'disable-model-invocation', 'user-invocable', 'argument-hint', 'context', 'agent', 'hooks', 'version']);
const MAX_SKILL_BYTES = 10 * 1024 * 1024;

export const SECRET_PATTERNS = [
  ['ключ Anthropic', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['ключ OpenAI', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/],
  ['токен GitHub', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}/],
  ['ключ AWS', /\bAKIA[0-9A-Z]{16}\b/],
  ['токен Slack', /\bxox[baprs]-[A-Za-z0-9-]{10,}/],
  ['ключ Google', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['токен Telegram-бота', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/],
  ['приватный ключ', /-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----/],
];

function isBinary(buffer) {
  const n = Math.min(buffer.length, 8000);
  for (let i = 0; i < n; i++) if (buffer[i] === 0) return true;
  return false;
}

export function validateSkill(skill, config, reserved = new Set()) {
  const errors = [];
  const warnings = [];
  const categories = config.categories.map((c) => c.id);

  if (!skill.exists) {
    errors.push('нет файла SKILL.md в папке скилла');
    return { errors, warnings };
  }
  if (!skill.hasFrontmatter) {
    errors.push('SKILL.md должен начинаться с блока полей между строками --- (см. templates/skill/SKILL.md)');
    return { errors, warnings };
  }
  if (skill.parseError) {
    errors.push(`не читается блок полей (YAML): ${skill.parseError}`);
    return { errors, warnings };
  }

  // name
  if (!skill.name) errors.push('нет поля name');
  else {
    if (!NAME_RE.test(skill.name)) errors.push(`name «${skill.name}»: только строчные латинские буквы, цифры и дефисы`);
    if (skill.name.length > 64) errors.push('name длиннее 64 символов');
    if (skill.name !== skill.slug) errors.push(`name «${skill.name}» должен совпадать с именем папки «${skill.slug}»`);
    if (/anthropic|claude/.test(skill.name)) errors.push('в name нельзя слова «anthropic» и «claude»: claude.ai не примет такой скилл');
    if (reserved.has(skill.name)) errors.push(`name «${skill.name}» зарезервирован банком`);
  }

  // description
  if (!skill.description) errors.push('нет поля description: агент по нему решает, когда включать скилл');
  else {
    if (skill.description.length > 1024) errors.push(`description длиннее 1024 символов (${skill.description.length})`);
    if (/[<>]/.test(skill.description)) errors.push('в description нельзя угловые скобки < >');
    if (/\bTODO\b/.test(skill.description)) errors.push('description ещё не заполнен: замените TODO на описание');
    if (skill.description.length < 40) warnings.push('description очень короткий: опишите, что делает скилл и когда его включать');
  }

  // metadata
  if (!skill.fm.metadata) errors.push('нет блока metadata (author, category): см. templates/skill/SKILL.md');
  else {
    if (!skill.author) errors.push('нет metadata.author: кто автор скилла');
    if (!skill.category) errors.push(`нет metadata.category. Варианты: ${categories.join(', ')}`);
    else if (!categories.includes(skill.category)) errors.push(`metadata.category «${skill.category}» не из списка: ${categories.join(', ')}`);
    for (const [key, value] of Object.entries(skill.meta)) {
      if (value !== null && typeof value === 'object' && !(key === 'tags' && Array.isArray(value))) {
        warnings.push(`metadata.${key}: лучше строкой, claude.ai ждёт в metadata только строки`);
      }
    }
    if (Array.isArray(skill.meta.tags)) warnings.push('metadata.tags лучше строкой через запятую: "seo, youtube"');
  }

  for (const key of Object.keys(skill.fm)) {
    if (ALLOWED_TOP.has(key)) continue;
    if (CLAUDE_CODE_TOP.has(key)) warnings.push(`поле ${key} понимает только Claude Code, claude.ai его не примет`);
    else warnings.push(`лишнее поле ${key}: перенесите его в metadata`);
  }

  // файлы
  let total = 0;
  for (const f of skill.files) {
    total += f.size;
    const base = path.basename(f.rel);
    if (/^\.env(\..*)?$/.test(base) && base !== '.env.example') errors.push(`файл ${f.rel}: .env с ключами в публичный банк класть нельзя`);
    if (f.size > 2 * 1024 * 1024) continue;
    const buffer = fs.readFileSync(f.full);
    if (isBinary(buffer)) continue;
    const text = buffer.toString('utf8');
    for (const [label, re] of SECRET_PATTERNS) {
      if (re.test(text)) errors.push(`файл ${f.rel}: похоже на ${label}. Уберите ключ и перевыпустите его`);
    }
  }
  if (total > MAX_SKILL_BYTES) errors.push(`скилл весит ${(total / 1048576).toFixed(1)} МБ, лимит 10 МБ: большие файлы держите по ссылке`);

  return { errors, warnings };
}

export function validateAll(skills, config) {
  const reserved = new Set([config.bundle, config.marketplace]);
  return skills.map((skill) => ({ skill, ...validateSkill(skill, config, reserved) }));
}

export function printReport(results) {
  let errorCount = 0;
  let warnCount = 0;
  for (const { skill, errors, warnings } of results) {
    if (!errors.length && !warnings.length) continue;
    console.log(`\nskills/${skill.slug}`);
    for (const e of errors) console.log(`  ошибка: ${e}`);
    for (const w of warnings) console.log(`  внимание: ${w}`);
    errorCount += errors.length;
    warnCount += warnings.length;
  }
  return { errorCount, warnCount };
}

// ---------- даты и номера ----------

function gitAddedDate(file) {
  try {
    const rel = path.relative(ROOT, file);
    const out = execFileSync('git', ['log', '--diff-filter=A', '--follow', '--format=%aI', '--', rel], {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString().trim();
    const lines = out.split('\n').filter(Boolean);
    return lines.length ? lines[lines.length - 1] : '';
  } catch {
    return '';
  }
}

// Номер скилла = порядок, в котором он попал в банк (по первому коммиту SKILL.md).
export function assignNumbers(skills) {
  const now = new Date().toISOString();
  for (const s of skills) {
    const metaDate = s.addedMeta ? new Date(s.addedMeta) : null;
    const metaIso = metaDate && !Number.isNaN(metaDate.getTime()) ? metaDate.toISOString() : '';
    s.added = gitAddedDate(s.file) || metaIso || now;
  }
  const ordered = [...skills].sort((a, b) => a.added.localeCompare(b.added) || a.slug.localeCompare(b.slug));
  ordered.forEach((s, i) => {
    s.number = i + 1;
    s.bib = String(i + 1).padStart(3, '0');
  });
  return ordered;
}

// ---------- мелочи ----------

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function writeIfChanged(file, content) {
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (prev === content) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return true;
}
