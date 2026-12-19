// npm run new -- my-skill [--title "Название"] [--category seo] [--author "Имя"] [--description "..."]
// Создаёт skills/my-skill/SKILL.md из шаблона. Чего не хватает, спросит в терминале.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { ROOT, SKILLS_DIR, NAME_RE, loadConfig, humanize } from './lib.mjs';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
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

let name = args._[0] || (await ask('Имя скилла латиницей через дефис (например youtube-to-seo): '));
name = name.trim();
if (!NAME_RE.test(name)) fail(`Имя «${name}» не подходит: только строчные латинские буквы, цифры и дефисы.`);
if (/anthropic|claude/.test(name)) fail('В имени нельзя слова «anthropic» и «claude».');
if ([config.bundle, config.marketplace].includes(name)) fail(`Имя «${name}» занято самим банком.`);
const dir = path.join(SKILLS_DIR, name);
if (fs.existsSync(dir)) fail(`Папка skills/${name} уже есть.`);

const ids = config.categories.map((c) => c.id);
let category = args.category;
if (!category && interactive) {
  console.log('\nКатегории:');
  config.categories.forEach((c, i) => console.log(`  ${i + 1}. ${c.id} (${c.ru})`));
  const answer = await ask('Номер или id категории: ');
  category = ids[Number(answer) - 1] || answer;
}
if (!ids.includes(category)) fail(`Категория «${category ?? ''}» не из списка: ${ids.join(', ')}`);

let author = args.author;
if (!author) {
  let gitName = '';
  try { gitName = execFileSync('git', ['config', 'user.name'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* нет git */ }
  author = (await ask(`Автор${gitName ? ` [${gitName}]` : ''}: `)) || gitName;
}
if (!author) fail('Укажите автора: --author "Имя Фамилия"');

const title = args.title || (await ask(`Название для каталога [${humanize(name)}]: `)) || humanize(name);
const description = args.description || (await ask('Что делает скилл и когда агенту его включать (одно-два предложения): '))
  || 'TODO: что делает скилл и когда агенту его включать.';
rl?.close();

const q = (v) => JSON.stringify(v);
const template = fs.readFileSync(path.join(ROOT, 'templates', 'skill', 'SKILL.md'), 'utf8');
const text = template
  .replace('{{name}}', name)
  .replace('{{description}}', q(description))
  .replace('{{title}}', q(title))
  .replace('{{summary}}', q(''))
  .replace('{{author}}', q(author))
  .replace('{{category}}', category)
  .replace('{{heading}}', title);

fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'SKILL.md'), text);

console.log(`\nГотово: skills/${name}/SKILL.md
Дальше:
  1. Допишите инструкцию в SKILL.md${description.startsWith('TODO') ? ' и поле description' : ''}.
  2. Положите рядом нужные файлы (скрипты, примеры, шаблоны).
  3. npm run check
  4. npm run dev  (посмотреть карточку на http://localhost:4321)`);
