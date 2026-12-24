#!/usr/bin/env node
// Regression: full-screen map (ADR 0064). D-pad down (faked gamepad) and N toggle the overlay in play,
// it draws the explored depth in the camera angle, fixed (the whole level fits), frays open edges into the
// unexplored, hides the minimap, and the game keeps running.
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
    const m = await import('./js/bigmap.js'), G = window.__G;
    const B = m.isoBasis(G.camera), box = m.levelBox(G.map.grid, 128, 128), f = m.isoFit(box, 1280, 720, B);
    // every corner of the level lands on screen: the map never needs to scroll
    const pts = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, z]) => [f.ox + x * f.ax + z * f.bx, f.oy + x * f.ay + z * f.by]);
    const inside = pts.every(([x, y]) => x >= 0 && x <= 1280 && y >= 0 && y <= 720);
    // iso: world x runs right-and-down or right-and-up on screen, not straight across like a top-down map
    return { inside, iso: Math.abs(f.ay) > 0.05 * Math.abs(f.ax), stats: m.bigmapStats() };
  });
  check(geo.inside, 'the whole level fits the screen (no scrolling)');
  check(geo.iso, 'the map is drawn in the camera angle (isometric)');
  check(geo.stats.frays > 0, `open ground into the unexplored is frayed (${geo.stats.frays} edges)`);
  // the frame is fixed: walking does not move the map
  const o1 = await page.evaluate(async () => { const m = await import('./js/bigmap.js'); return m.isoFit(m.bigmapStats().box, 1280, 720, m.isoBasis(window.__G.camera)).ox; });
  await page.evaluate(() => { window.__G.player.pos.x += 3; });
  await page.waitForTimeout(500);
  const o2 = await page.evaluate(async () => { const m = await import('./js/bigmap.js'); return m.isoFit(m.bigmapStats().box, 1280, 720, m.isoBasis(window.__G.camera)).ox; });
  check(Math.abs(o1 - o2) < 0.01, 'the map does not scroll with the hero');
  // opacity: default 65 %, set in the pause menu (Map opacity row), remembered
  const cssOp = () => page.evaluate(() => +getComputedStyle(document.getElementById('bigmap')).opacity);
  check(Math.abs((await cssOp()) - 0.65) < 0.01, `map overlay defaults to 65 % opacity (${await cssOp()})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); }
  const row = await page.evaluate(() => document.querySelector('#pause .opt.sel')?.textContent || '');
  check(/Map opacity/.test(row) && /65%/.test(row), `pause menu has a Map opacity row (${row.trim()})`);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(250); }
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('seraphfall.map') || '{}').opacity);
  check(Math.abs(stored - 0.5) < 0.001, `three steps left store 50 % (${stored})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  check(await isOpen() && Math.abs((await cssOp()) - 0.5) < 0.01, `back in play the map shows at 50 % (${await cssOp()})`);
  if (shots) await page.screenshot({ path: path.join(shots, 'bigmap-50.png') });
  // fights hide the open map; it comes back after a moment of calm (amendment of ADR 0064)
  const held = () => page.evaluate(() => document.getElementById('skMap').classList.contains('held'));
  const until = (show) => page.waitForFunction((s) => document.getElementById('bigmap').classList.contains('show') === s, show, { timeout: 60000 }).then(() => true, () => false);
  const calmDown = () => page.evaluate(() => { const G = window.__G; for (const e of G.enemies) e.active = false; G.enemies = G.enemies.filter((e) => e !== window.__foe); G.player.lastHurtT = null; });
  const fight = () => page.evaluate(() => { window.__foe = window.__dbg.foe('brute', 9, 0); });
  await calmDown(); await page.waitForTimeout(500);
  await fight();
  check(await until(false), 'a fight hides the open map');
  check(await held() && await page.evaluate(() => window.__G.bigmap && !document.body.classList.contains('bigmap-open')), 'the map slot shows it is waiting, the minimap is back');
  if (shots) await page.screenshot({ path: path.join(shots, 'bigmap-fight.png') });
  await calmDown();
  check(await until(true) && await page.waitForFunction(() => !document.getElementById('skMap').classList.contains('held'), null, { timeout: 10000 }).then(() => true, () => false), 'after the fight it comes back by itself');
  check(await page.evaluate(() => window.__G.calmT >= 1.5), 'it waits for 1.5 s of calm');
  await fight(); await until(false);
  await padDown();
  check(await isOpen() && await page.evaluate(() => window.__G.inCombat), 'the map button shows it during the fight');
  await padDown();
  check(!(await isOpen()) && !(await held()), 'one more press closes it');
  await calmDown(); await page.waitForFunction(() => window.__G.calmT > 2, null, { timeout: 60000 });
  check(!(await isOpen()), 'closed in a fight, it stays closed afterwards');
} catch (e) { console.log('FAIL', e.message); fail++; }
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
