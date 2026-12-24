#!/usr/bin/env node
// Smoke test: no way back up in a Depth Trial (ADR 0059, Chris 2026-12-24). Walks a trial hero into the stairs up on
// depths 3 and 8 and on a carried-on depth, then checks that a normal run still walks up.
//   node tools/regress/trial-way-up.mjs [shot_dir]   (needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
  await page.goto(url + '?dev=1&wisp=off');
  await page.waitForFunction(() => window.__G && window.__trial && window.__G.mode === 'title', null, { timeout: 90000 });
  const until = (fn, arg, ms = 60000) => page.waitForFunction(fn, arg, { timeout: ms });
  const start = async (depth) => {
    await page.evaluate((d) => window.__trial.start({ path: 'bow', hero: 'ranger', tier: 0, depth: d, set: 'default' }), depth);
    await until((d) => window.__G.mode === 'play' && window.__G.level === d && window.__G.trial, depth);
    await page.evaluate(() => { const G = window.__G; G.player.iframes = 1e9; for (const e of G.enemies) e.active = false; });
  };
  // hold W from the arrival spot into the stairs and see where the hero ends up
  const walkUp = async () => {
    await page.evaluate(() => { const G = window.__G; window.__dbg.toStairs('up'); G.stairsArmed = true; window.__said = [];
      window.__obs ??= new MutationObserver((m) => m.forEach((r) => r.addedNodes.forEach((n) => window.__said.push(n.textContent)))); window.__obs.observe(document.getElementById('toasts'), { childList: true }); }); // toasts fade by the wall clock, headless frames are slow
    const t0 = await page.evaluate(() => window.__G.time), l0 = await page.evaluate(() => window.__G.level);
    await page.keyboard.down('KeyW');
    await until(([t, l]) => window.__G.time > t + 1.5 || window.__G.level !== l || window.__G.mode === 'transition', [t0, l0]);
    await page.keyboard.up('KeyW');
    await until(() => window.__G.mode === 'play');
    return page.evaluate(() => { const G = window.__G, s = G.map.stairsUp; return { level: G.level, dz: s ? +(G.player.pos.z - s.z).toFixed(2) : null, shut: !!G.map.upShut, text: window.__said.join(' | ') }; });
  };
  for (const depth of [3, 8]) {
    await start(depth);
    const foes = await page.evaluate(() => window.__G.enemies.map((e) => [e.name, +e.home?.x || 0]).length);
    const r = await walkUp();
    check(r.level === depth && r.shut && r.dz > 0.5, `trial depth ${depth}: the bars stop the hero (depth ${r.level}, ${r.dz} m in front, ${foes} foes)`);
    check(/way up is closed/i.test(r.text), `trial depth ${depth}: a line says the way up is closed`);
    if (shots) await page.screenshot({ path: `${shots}/way-up-${depth}.png` });
    await page.evaluate(() => window.__dbg.up()); await page.waitForTimeout(1200);
    check(await page.evaluate((d) => window.__G.level === d && window.__G.mode === 'play', depth), `trial depth ${depth}: the stairs cannot be taken by code either`);
  }
  // the carried-on depth of a trial is closed as well
  await start(3);
  await page.evaluate(() => window.__dbg.next());
  await until(() => window.__G.level === 4);
  const n = await walkUp();
  check(n.level === 4 && n.shut, 'going on to the next depth: closed there too');
  // leaving the trial: a normal run still walks up
  await page.evaluate(() => window.__trial.stop?.());
  await page.goto(url + '?dev=1&wisp=off&mods=off');
  await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
  await page.reload();
  await until(() => window.__G && window.__G.mode === 'title', null, 90000);
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play')); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
  await page.evaluate(() => { window.__dbg.next(); window.__G.player.iframes = 1e9; });
  await until(() => window.__G.level === 2);
  const u = await walkUp();
  check(u.level === 1, `a normal run still walks up the stairs (depth ${u.level})`);
  check(errors.length === 0, 'no page errors');
} catch (e) { console.log('FAIL', e.message); fail++; } finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
