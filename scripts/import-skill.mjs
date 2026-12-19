// npm run import -- <папка-со-скиллом | архив.zip> [--name new-name] [--category seo] [--author "Имя"]
//                    [--title "Название"] [--summary "Фраза для карточки"] [--source "Откуда"] [--source-url URL] [--tags "a, b"] [--force]
// Копирует готовый скилл в skills/, дописывает поля банка в SKILL.md и сразу проверяет.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import YAML from 'yaml';
import {
  SKILLS_DIR, NAME_RE, loadConfig, splitFrontmatter, loadSkill, validateSkill, printReport,
} from './lib.mjs';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') args.force = true;
    else if (a.startsWith('--')) {
      const [key, inline] = a.slice(2).split('=', 2);
      args[key] = inline ?? argv[++i] ?? '';
    } else args._.push(a);
  }
  return args;
}

const config = loadConfig();
const args = parseArgs(process.argv.slice(2));
const interactive = process.stdin.isTTY;
const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;
const ask = async (q) => (rl ? (await rl.question(q)).trim() : '');
const fail = (msg) => { console.error(msg); rl?.close(); process.exit(1); };

const input = args._[0];
if (!input) fail('Укажите папку или zip: npm run import -- ~/.claude/skills/my-skill');
const inputPath = path.resolve(input.replace(/^~(?=$|\/)/, os.homedir()));
if (!fs.existsSync(inputPath)) fail(`Не нашёл ${inputPath}`);

// 1. Найти папку, где лежит SKILL.md
let sourceDir = inputPath;
let tmp = null;
if (fs.statSync(inputPath).isFile()) {
  if (!inputPath.endsWith('.zip')) fail('Можно передать папку или .zip');
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qr-import-'));
  execFileSync('unzip', ['-q', inputPath, '-d', tmp]);
  sourceDir = tmp;
}
function findSkillDir(dir, depth = 0) {
  if (fs.existsSync(path.join(dir, 'SKILL.md'))) return dir;
  if (depth >= 2) return null;
  const subdirs = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.') && d.name !== '__MACOSX');
  for (const d of subdirs) {
    const found = findSkillDir(path.join(dir, d.name), depth + 1);
    if (found) return found;
  }
  return null;
}
sourceDir = findSkillDir(sourceDir);
if (!sourceDir) fail('Внутри нет файла SKILL.md. Скилл банка — это папка с SKILL.md.');

// 2. Имя
const original = fs.readFileSync(path.join(sourceDir, 'SKILL.md'), 'utf8');
const { raw, body } = splitFrontmatter(original);
// Claude Code прощает строки вроде «description: Делает X. Триггеры: «...»», а строгий YAML нет.
// Такие однострочные значения берём в кавычки.
function repairFrontmatter(text) {
  return text.split('\n').map((line) => {
    const m = line.match(/^([A-Za-z0-9_-]+):[ \t]+(.+)$/);
    if (!m) return line;
    const value = m[2].trim();
    if (/^["'[{|>&*!]/.test(value)) return line;
    if (!/: |\s#/.test(value)) return line;
    return `${m[1]}: ${JSON.stringify(value)}`;
  }).join('\n');
}

let doc;
const parse = (text) => {
  const d = YAML.parseDocument(text);
  if (d.errors.length) throw d.errors[0];
  return d;
};
if (raw === null) doc = new YAML.Document({});
else {
  try {
    doc = parse(raw);
  } catch (err) {
    try {
      doc = parse(repairFrontmatter(raw));
      console.log('Поля SKILL.md были записаны не по правилам YAML (двоеточие без кавычек), взял их в кавычки.');
    } catch {
      fail(`Не читается блок полей SKILL.md: ${err.message.split('\n')[0]}`);
    }
  }
}
if (!doc.contents) doc.contents = doc.createNode({});

const normalize = (s) => String(s).toLowerCase().replace(/[\s_]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
let name = normalize(args.name || doc.get('name') || path.basename(sourceDir));
if (!NAME_RE.test(name)) name = normalize(await ask('Имя скилла латиницей через дефис: '));
if (!NAME_RE.test(name)) fail('Не получилось подобрать имя. Передайте --name my-skill');
if (/anthropic|claude/.test(name)) fail(`В имени «${name}» есть «anthropic» или «claude». Передайте другое: --name ...`);

const target = path.join(SKILLS_DIR, name);
if (fs.existsSync(target) && !args.force) fail(`skills/${name} уже есть. Чтобы заменить, добавьте --force`);

// 3. Поля банка
const ids = config.categories.map((c) => c.id);
const getMeta = (key) => doc.getIn(['metadata', key]);
let category = args.category || getMeta('category');
if (!ids.includes(category) && interactive) {
  console.log('\nКатегории:');
  config.categories.forEach((c, i) => console.log(`  ${i + 1}. ${c.id} (${c.ru})`));
  const answer = await ask('Номер или id категории: ');
  category = ids[Number(answer) - 1] || answer;
}
if (!ids.includes(category)) fail(`Категория «${category ?? ''}» не из списка: ${ids.join(', ')}. Передайте --category`);

let author = args.author || getMeta('author') || (await ask('Автор скилла (кто его сделал): '));
if (!author) fail('Укажите автора: --author "Имя Фамилия"');
const summary = args.summary || getMeta('summary')
  || (await ask('Одна фраза для карточки на сайте, человеческим языком (Enter, чтобы взять начало description): '));
rl?.close();

doc.set('name', name);
doc.setIn(['metadata', 'author'], String(author));
doc.setIn(['metadata', 'category'], category);
if (args.title) doc.setIn(['metadata', 'title'], args.title);
if (summary) doc.setIn(['metadata', 'summary'], String(summary));
if (args.source) doc.setIn(['metadata', 'source'], args.source);
if (args['source-url']) doc.setIn(['metadata', 'source_url'], args['source-url']);
if (args.tags) doc.setIn(['metadata', 'tags'], args.tags);

// 4. Копия без мусора и без .env
const SKIP = new Set(['.DS_Store', 'node_modules', '.git', '__pycache__', '.venv', '__MACOSX']);
const skipped = [];
if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(sourceDir, target, {
  recursive: true,
  filter: (src) => {
    const base = path.basename(src);
    if (SKIP.has(base)) return false;
    if (/^\.env(\..*)?$/.test(base) && base !== '.env.example') { skipped.push(path.relative(sourceDir, src)); return false; }
    return true;
  },
});
fs.writeFileSync(path.join(target, 'SKILL.md'), `---\n${doc.toString({ lineWidth: 0 })}---\n${body}`);
if (tmp) fs.rmSync(tmp, { recursive: true, force: true });

console.log(`Скопировано в skills/${name}`);
if (skipped.length) console.log(`Не скопированы файлы с ключами: ${skipped.join(', ')}`);

// 5. Проверка
const skill = loadSkill(name);
const result = validateSkill(skill, config, new Set([config.bundle, config.marketplace]));
const { errorCount } = printReport([{ skill, ...result }]);
console.log(errorCount ? '\nПоправьте ошибки в SKILL.md и запустите npm run check.' : '\nПроверка пройдена. Посмотреть карточку: npm run dev');
process.exit(errorCount ? 1 : 0);
