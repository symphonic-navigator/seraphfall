#!/usr/bin/env node
// Regression: full-screen map (ADR 0064). D-pad down (faked gamepad) and N toggle the overlay in play,
// it draws the explored depth with the hero and the way down, hides the minimap, and the game keeps running.
//   node tools/regress/bigmap.mjs [shot_dir] [root]   (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
// a fake standard gamepad whose D-pad down we can press (button 13)
await page.addInitScript(() => {
  const btn = () => Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  window.__pad = { connected: false, mapping: 'standard', axes: [0, 0, 0, 0], buttons: btn(), id: 'fake', index: 0 };
  navigator.getGamepads = () => [window.__pad.connected ? window.__pad : null];
});
const padDown = async () => {
  await page.evaluate(() => { window.__pad.connected = true; window.__pad.buttons[13] = { pressed: true, value: 1 }; });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__pad.buttons[13] = { pressed: false, value: 0 }; });
  await page.waitForTimeout(700);
};
const isOpen = () => page.evaluate(() => document.getElementById('bigmap')?.classList.contains('show') || false);
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);
  }
  await page.evaluate(() => window.__dbg.next());
  await page.waitForFunction(() => window.__G.level >= 1 && window.__G.mode === 'play' && window.__G.map && !window.__G.map.isTown, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__dbg.god());
  // explore: reveal everything within 40 tiles of the hero, plus the stairs hall
  await page.evaluate(() => {
    const G = window.__G, p = G.player, W = 128, sp = G.map.rooms[G.map.stairs];
    for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) if (Math.hypot(x - p.pos.x, z - p.pos.z) < 40) G.revealed[z * W + x] = 1;
    for (let z = sp.y - 1; z <= sp.y + sp.h; z++) for (let x = sp.x - 1; x <= sp.x + sp.w; x++) G.revealed[z * W + x] = 1;
  });
  check(!(await isOpen()), 'map starts closed');
  await padDown();
  check(await isOpen(), 'D-pad down opens the full-screen map');
  check(await page.evaluate(() => getComputedStyle(document.getElementById('mini')).opacity === '0'), 'minimap hides while the map is open');
  const ink = await page.evaluate(() => {
    const c = document.getElementById('bigmap'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let bright = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 200 && d[i] + d[i + 1] + d[i + 2] > 500) bright++;
    return bright;
  });
  check(ink > 200, `map draws walls and markers (${ink} bright samples)`);
  const t0 = await page.evaluate(() => window.__G.time);
  await page.waitForTimeout(1500);
  check(await page.evaluate((t) => window.__G.time > t, t0), 'game keeps running under the map');
  if (shots) {
    await page.screenshot({ path: path.join(shots, 'bigmap-depth.png') });
    const png = await page.evaluate(() => document.getElementById('bigmap').toDataURL('image/png'));
    await writeFile(path.join(shots, 'bigmap-canvas.png'), Buffer.from(png.split(',')[1], 'base64'));
  }
  await padDown();
  check(!(await isOpen()), 'D-pad down again closes it');
  await page.keyboard.press('KeyN'); await page.waitForTimeout(700);
  check(await isOpen(), 'N opens it on the keyboard');
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  check(!(await isOpen()), 'pause hides it');
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  check(await isOpen(), 'back in play it is open again');
  const geo = await page.evaluate(async () => {
    const m = await import('./js/bigmap.js');
    const f = m.fitBox({ x0: 10, y0: 10, x1: 20, y1: 20 }, 1280, 720, 128, 128);
    return { s: f.s, max: m.BIGMAP.maxScale, box: m.revealedBox(new Uint8Array(16).fill(0), 4, 4) };
  });
  check(geo.s <= geo.max && geo.box === null, 'fitBox caps the zoom, revealedBox is null for an unexplored map');
} catch (e) { console.log('FAIL', e.message); fail++; }
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
