// npm run check — проверяет все скиллы в skills/. Код выхода 1, если есть ошибки.
import { loadConfig, loadSkills, validateAll, printReport } from './lib.mjs';

const config = loadConfig();
const skills = loadSkills();
const results = validateAll(skills, config);
const { errorCount, warnCount } = printReport(results);

if (!skills.length) console.log('В skills/ пока нет ни одного скилла.');
console.log(`\nПроверено скиллов: ${skills.length}. Ошибок: ${errorCount}. Предупреждений: ${warnCount}.`);
if (errorCount) {
  console.log('Исправьте ошибки и запустите npm run check ещё раз.');
  process.exit(1);
}
