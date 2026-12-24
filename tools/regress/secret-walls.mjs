#!/usr/bin/env node
// Regression: a secret room's crumbling wall caves in when the hero passes within 1 m of it (ADR 0097), not from
// further away, not twice, and hits still break it from a distance. Checked on several depths.
//   node tools/regress/secret-walls.mjs     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
let fail = 0, tested = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
try {
  await page.goto(url + '?nosave&wisp=off&pet=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  const wait = () => page.evaluate(async () => { const G = window.__G, t = G.time; while (G.time < t + 0.15) await new Promise((r) => setTimeout(r, 50)); });
  // puts the hero beside the first unbroken secret wall, `gap` metres between body and wall face
  const stand = (gap) => page.evaluate((gap) => {
    const G = window.__G, c = G.map.cracks.find((k) => !k.broken), [x, z] = c.tiles[0], d = 0.5 + G.player.r + gap;
    window.__c = c; G.player.pos.x = x - c.dir[0] * d; G.player.pos.z = z - c.dir[1] * d;
  }, gap);
  const state = () => page.evaluate(() => {
    const G = window.__G, c = window.__c;
    return { broken: c.broken, secrets: G.run.secrets || 0, open: c.tiles.every(([x, y]) => G.map.roomId[y * G.map.W + x] === c.room) };
  });
  for (const L of [3, 7]) {
    await page.evaluate((L) => { const G = window.__G; window.__dbg.goto(L, 4242 + L); }, L);
    await page.waitForFunction((L) => window.__G.level === L && window.__G.mode === 'play' && window.__G.map?.cracks, L, { timeout: 90000 });
    if (!(await page.evaluate(() => window.__G.map.cracks.length))) { console.log(`     depth ${L}: this seed has no secret room`); continue; }
    await page.evaluate(() => { const G = window.__G; window.__dbg.god(true); for (const e of G.enemies) { e.active = false; e.pos.x += 300; } });
    const n0 = (await page.evaluate(() => window.__G.run.secrets)) || 0;
    await stand(1.3); await wait();
    check(!(await state()).broken, `depth ${L}: the wall stands while the hero is 1.3 m away`);
    await stand(0.9); await wait(); await wait();
    const s = await state();
    check(s.broken && s.open, `depth ${L}: it caves in at 0.9 m and the way is open`);
    check(s.secrets === n0 + 1, `depth ${L}: counted once (${n0} -> ${s.secrets})`);
    tested++;
  }
  check(tested > 0, `secret rooms tested on ${tested} depths`);
  // hits from a distance still work: a fresh depth, the hero far away
  await page.evaluate(() => window.__dbg.goto(1, 777));
  await page.waitForFunction(() => window.__G.level === 1 && window.__G.mode === 'play' && window.__G.map?.cracks?.some((c) => !c.broken), null, { timeout: 90000 });
  await stand(3);
  const hits = await page.evaluate(async () => {
    const b = await import('./js/branches.js'), c = window.__c, out = [];
    for (let i = 0; i < 3; i++) { b.hitCracksAt(c.tiles[0][0], c.tiles[0][1], 0.2, 1); out.push(c.broken); }
    return out;
  });
  check(hits.join() === 'false,false,true', `three hits from 3 m away break it (${hits})`);
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
