// Kestrel Reach — headless verification and screenshots.
// Loads the game in headless Chromium, runs the mission autopilot on
// several seeds, and asserts the full mission is winnable. With --shots
// it also stages and captures the four screenshots into screenshots/.
//
// Usage:
//   node verify.mjs            (win the mission on seeds 1, 7, 42)
//   node verify.mjs --shots    (capture the 4 screenshots)
//   node verify.mjs --seed 7   (one seed only)
// Playwright is expected at ../.pw/node_modules (installed once with
// `npm install playwright-core`); it falls back to a bare import.

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const GAME_DIR = join(HERE, 'game');
const SHOTS_DIR = join(HERE, 'screenshots');
const PW_DIR = join(HERE, '..', '.pw', 'node_modules');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

async function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright-core');
  } catch {
    const mod = await import(pathToFileURL(join(PW_DIR, 'playwright-core', 'index.mjs')).href);
    return mod;
  }
}

function serveGame() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      let path = normalize(join(GAME_DIR, decodeURIComponent(url.pathname)));
      if (!path.startsWith(GAME_DIR)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      if (path.endsWith('/')) path = join(path, 'index.html');
      if (!existsSync(path) || !statSync(path).isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream' });
      res.end(readFileSync(path));
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function findChromeHeadlessShell() {
  const base = join(process.env.HOME || '', '.cache', 'ms-playwright');
  for (const name of readdirSync(base)) {
    if (name.startsWith('chromium_headless_shell-')) {
      const bin = join(base, name, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
      if (existsSync(bin)) return bin;
    }
  }
  return undefined;
}

// Win the full mission on one seed. Returns the end state.
async function runSeed(browser, port, seed, timeScale) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push('pageerror: ' + String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push('console: ' + msg.text());
  });
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=${seed}&autopilot=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__kestrel, null, { timeout: 15000 });
  await page.evaluate((ts) => {
    window.__kestrel.setTimeScale(ts);
    window.__kestrel.startMission();
  }, timeScale);
  // Wait for the mission to end (won or lost), up to 3 real minutes.
  const deadline = Date.now() + 180000;
  let state = null;
  while (Date.now() < deadline) {
    state = await page.evaluate(() => window.__kestrel.state());
    if (state.phase === 'won' || state.phase === 'lost') break;
    await page.waitForTimeout(500);
  }
  const shot = state && state.phase === 'won'
    ? await page.screenshot({ type: 'jpeg', quality: 82 }).catch(() => null)
    : null;
  await page.close();
  return { seed, state, errors, winShot: shot };
}

const SCENES = [
  { scene: 'start', file: '1-start.jpg' },
  { scene: 'play', file: '2-play.jpg' },
  { scene: 'discovery', file: '3-discovery.jpg' },
  { scene: 'end', file: '4-end.jpg' },
];

async function takeShots(browser, port) {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const results = [];
  for (const { scene, file } of SCENES) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (err) => errors.push('pageerror: ' + String(err)));
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=1&scene=${scene}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__kestrel && window.__sceneReady, null, { timeout: 15000 });
    // One beat for the staged frame to paint, then capture at once —
    // the discovery scene's scan finishes about a second after staging.
    await page.waitForTimeout(350);
    let quality = 82;
    let buf = await page.screenshot({ type: 'jpeg', quality });
    while (buf.length > 262144 && quality > 40) {
      quality -= 8;
      buf = await page.screenshot({ type: 'jpeg', quality });
    }
    const out = join(SHOTS_DIR, file);
    writeFileSync(out, buf);
    results.push({ scene, file, bytes: buf.length, quality, errors });
    await page.close();
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const doShots = args.includes('--shots');
  const seedArg = args.find((a) => a.startsWith('--seed='));
  const seeds = seedArg ? [parseInt(seedArg.split('=')[1], 10)] : [1, 7, 42];
  const timeScale = 6;

  const { chromium } = await loadPlaywright();
  const { server, port } = await serveGame();
  const executablePath = findChromeHeadlessShell();
  const browser = await chromium.launch({
    executablePath,
    args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader'],
  });

  let failed = false;
  try {
    for (const seed of seeds) {
      const { state, errors, winShot } = await runSeed(browser, port, seed, timeScale);
      const won = state && state.phase === 'won';
      console.log(
        `seed ${seed}: phase=${state ? state.phase : 'timeout'} ` +
        `elapsed=${state ? state.elapsed.toFixed(1) : '-'}s ` +
        `hull=${state ? Math.round(state.hull) : '-'} ` +
        `fuel=${state ? Math.round(state.fuel) : '-'} ` +
        `credits=${state ? Math.floor(state.credits) : '-'} ` +
        `surveyed=${state ? state.surveyed : '-'} scanned=${state ? state.scanned : '-'}` +
        (state && state.winStats ? ` win=${JSON.stringify(state.winStats)}` : '') +
        (state && state.loseReason ? ` lose=${state.loseReason}` : ''),
      );
      if (errors.length > 0) {
        console.log(`  errors: ${errors.join(' | ')}`);
        failed = true;
      }
      if (!won) {
        console.log(`  FAILED: mission not won on seed ${seed}`);
        failed = true;
      }
      if (won && winShot) {
        mkdirSync(SHOTS_DIR, { recursive: true });
        writeFileSync(join(SHOTS_DIR, `win-seed-${seed}.jpg`), winShot);
      }
    }
    if (doShots) {
      const shots = await takeShots(browser, port);
      for (const s of shots) {
        console.log(`shot ${s.file}: ${s.bytes} bytes (quality ${s.quality})${s.errors.length ? ' ERRORS: ' + s.errors.join(' | ') : ''}`);
        if (s.bytes > 262144 || s.errors.length > 0) failed = true;
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  if (failed) {
    console.log('VERIFY FAILED');
    process.exit(1);
  }
  console.log('VERIFY PASSED');
}

main().catch((err) => {
  console.error('verify crashed:', err);
  process.exit(1);
});
