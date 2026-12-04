// Verify Kestrel Reach v2: run the headless self-test on several seeds and take
// the 4 screenshots from shots.json. Usage: node verify.mjs [port]
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire('/home/hatch/workspace/makefun-bounty/arcade-shots/node_modules/playwright/package.json');
const { chromium } = require('playwright');

const entry = resolve(fileURLToPath(new URL('.', import.meta.url)));
const gameDir = join(entry, 'game');
const shotsDir = join(entry, 'screenshots');
const scenes = JSON.parse(readFileSync(join(entry, 'shots.json'), 'utf8'));
const port = Number(process.argv[2] || 8095);
const seeds = [1, 2, 3, 7, 42, 99, 123];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

const server = createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const file = resolve(join(gameDir, normalize(pathname)));
  if (file !== gameDir && !file.startsWith(gameDir + sep)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  try {
    const data = readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const browser = await chromium.launch();
const results = {};
try {
  for (const seed of seeds) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${port}/index.html?selftest=1&seed=${seed}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    const text = await page.evaluate(() => document.getElementById('selftest').textContent);
    results[seed] = { ...JSON.parse(text), errors, raw: text };
    await page.close();
  }
  // Determinism: run seed 1 again and compare the dossier text.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://127.0.0.1:${port}/index.html?selftest=1&seed=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
  const again = await page.evaluate(() => document.getElementById('selftest').textContent);
  results.determinism = again === results[1].raw;
  // Screenshots.
  mkdirSync(shotsDir, { recursive: true });
  for (const scene of scenes) {
    const shot = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    shot.on('pageerror', (e) => errors.push(String(e)));
    await shot.goto(`http://127.0.0.1:${port}/index.html${scene.query}`, { waitUntil: 'load' });
    await shot.waitForFunction(() => window.__shotReady === true, null, { timeout: 120000 });
    await shot.screenshot({ path: join(shotsDir, scene.name), type: 'jpeg', quality: 82 });
    console.log(`${scene.name} errors=${errors.length}${errors.length ? ' ' + errors.join(' | ') : ''}`);
    await shot.close();
  }
  await page.close();
} finally {
  await browser.close();
  server.close();
}
for (const seed of seeds) {
  const r = results[seed];
  console.log(`seed ${seed}: outcome=${r.outcome} seconds=${r.seconds} scanned=${r.scanned}/12 fuel=${r.fuel} hull=${r.hull} credits=${r.credits} tugCalls=${r.tugCalls} signal=${r.signalScanned} errors=${r.errors.length}`);
}
console.log('determinism seed1 repeat identical:', results.determinism);
