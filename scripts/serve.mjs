// npm run dev — собирает сайт, показывает его на http://localhost:4321
// и пересобирает при каждом сохранении в site/, skills/ и scripts/build.mjs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from './lib.mjs';

const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 4321;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.zip': 'application/zip',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function send(res, status, file) {
  res.writeHead(status, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = path.join(DIST, pathname);
  if (!file.startsWith(DIST)) {
    res.writeHead(403).end();
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!pathname.endsWith('/')) {
      res.writeHead(301, { location: `${pathname}/` }).end();
      return;
    }
    const index = path.join(file, 'index.html');
    if (fs.existsSync(index)) return send(res, 200, index);
  } else if (fs.existsSync(file)) {
    return send(res, 200, file);
  }
  send(res, 404, path.join(DIST, '404.html'));
}).listen(PORT, () => {
  console.log(`Сайт банка: http://localhost:${PORT}  (остановить: Ctrl+C)`);
});

let timer = null;
let building = false;
function rebuild(what) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (building) return rebuild(what);
    building = true;
    console.log(`\nИзменилось: ${what}. Пересобираю…`);
    spawn(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs')], { stdio: 'inherit' }).on('exit', (code) => {
      building = false;
      if (!code) console.log('Обновите страницу в браузере.');
    });
  }, 200);
}
for (const target of ['site', 'skills', 'hub.config.json', 'scripts/build.mjs']) {
  const full = path.join(ROOT, target);
  if (!fs.existsSync(full)) continue;
  fs.watch(full, { recursive: fs.statSync(full).isDirectory() }, (_, file) => rebuild(file ? `${target}/${file}` : target));
}
