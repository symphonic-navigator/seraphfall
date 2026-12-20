#!/usr/bin/env node
// Regression: casters escape when targeted (ADR 0049). A caster hit twice glides away, lands on
// free floor farther from the hero and in the hero's sight, and can't escape again during its cooldown.
//   node tools/regress/caster-escape.mjs     (serves the repo itself; needs playwright, see tools/lab)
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
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?nosave');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  // Enter through the title and the hero choice until the run starts (slow under software GL)
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);
  }

  // into the first depth, god mode, empty room
  await page.evaluate(() => window.__dbg.next());
  await page.waitForFunction(() => window.__G.level >= 1 && window.__G.mode === 'play' && window.__G.map, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__dbg.god(); window.__dbg.killRoom(); });
  const spawned = await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js'), dun = await import('./js/dungeon.js');
    const p = G.player;
    // an open stretch of floor: the hero, the caster 4 m east, and free floor up to 10 m east
    let hx = null, hz = null;
    const open = (x, z) => [0, 2, 4, 6, 8, 10].every((k) => dun.freeAt(x + k, z, 0.5) && dun.freeAt(x + k, z - 1.5, 0.5) && dun.freeAt(x + k, z + 1.5, 0.5));
    for (let z = 2; z < dun.H - 2 && hx === null; z++) for (let x = 2; x < dun.W - 14 && hx === null; x++) if (open(x, z) && dun.lineClear(x, z, x + 10, z)) { hx = x; hz = z; }
    if (hx === null) return { none: true };
    const sx = hx + 4, sz = hz;
    p.pos.x = hx; p.pos.z = hz; p.iframes = 1;
    const e = ent.spawnEnemy('caster', sx, sz, null, G.biome.id, G.level);
    e.active = true; e.alertT = 0; e.hp = e.maxHp = 1e6;
    // two landed hits are enough focus (ESCAPE.hitFocus 0.25 each, notice 0.5)
    ent.damageEnemy(e, 1, 'phys'); ent.damageEnemy(e, 1, 'phys');
    window.__esc = { e, d0: Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) };
    return true;
  });
  if (spawned !== true) console.log(spawned);
  check(spawned === true, 'hero and caster placed on open floor');
  await page.waitForFunction(() => !!window.__esc.e.glide, null, { timeout: 120000, polling: 50 }).catch(() => {});
  const res = await page.evaluate(async () => {
    const dun = await import('./js/dungeon.js'), pr = await import('./js/pressure.js');
    const { e, d0 } = window.__esc, p = window.__G.player, out = { glided: !!e.glide, focus: e.focus, st: e.state };
    if (!e.glide) return out;
    const tx = e.glide.tx, tz = e.glide.tz;
    out.free = dun.freeAt(tx, tz, 0.5);
    out.inSight = dun.lineClear(p.pos.x, p.pos.z, tx, tz);
    out.farther = Math.hypot(tx - p.pos.x, tz - p.pos.z) > d0;
    out.cd = e.escCd; out.cdMin = pr.ESCAPE.cd[0];
    return out;
  });
  await page.waitForFunction(() => !window.__esc.e.glide, null, { timeout: 120000, polling: 100 }).catch(() => {});
  Object.assign(res, await page.evaluate(async () => {
    const dun = await import('./js/dungeon.js'), { e } = window.__esc;
    return { onFloor: !e.glide && dun.freeAt(e.pos.x, e.pos.z, 0.3) };
  }));
  if (!res.glided) console.log(res);
  check(res.glided, 'a caster hit twice starts its escape glide');
  check(res.free && res.onFloor, 'it lands on free floor');
  check(res.inSight, 'the landing spot is in the hero\'s sight (not behind a wall)');
  check(res.farther, 'it ends up farther from the hero');
  check(res.cd >= res.cdMin, `cooldown set (${res.cd?.toFixed?.(2)} s)`);
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
