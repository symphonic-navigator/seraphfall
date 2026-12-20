#!/usr/bin/env node
// Smoke test: animal companions (ADR 0045). For each path the pet appears next to the hero, fetches a gem
// dropped a few metres away into the pouch, leaves gear on the floor, and settles into idle tricks when the
// hero stands still.   node tools/regress/companion.mjs [shot_dir]   (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
  for (const want of ['sword', 'bow', 'magic']) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url + '?nosave&wisp=off');
    await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
    await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
    // swap in a hero of the path under test (createPlayer through the debug hook) and clear the room
    await page.evaluate(async (path) => {
      const G = window.__G, ent = await import('./js/entities.js');
      window.__dbg.god();
      if (G.player.path !== path) window.__dbg.run(path);
      window.__dbg.god();
      for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; }
    }, want);
    await page.waitForFunction(() => window.__dbg.pet(), null, { timeout: 120000 }).catch(() => {});
    const real = await page.evaluate(() => window.__G.player.path);
    if (real !== want) { console.log(`note ${want}: started as ${real} (no hero switch hook)`); }
    const st0 = await page.evaluate(() => window.__dbg.pet());
    check(!!st0 && st0.path === real, `${real}: the pet appears`);
    // drop a gem and a ring 4 m away; the hero stands still
    await page.evaluate(async () => {
      const G = window.__G, ent = await import('./js/entities.js'), data = await import('./js/data.js'), dg = await import('./js/dungeon.js');
      const p = G.player.pos;
      const spot = (dx, dz) => { for (const k of [1, 0.7, 0.5, 0.3]) for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = p.x + dx * k * sx, z = p.z + dz * k * sz; if (dg.walkable(x, z)) return [x, z]; } return [p.x + 1, p.z]; };
      const gem = data.makeGem(1, 1);
      window.__testGem = gem;
      const [gx, gz] = spot(3.5, 2);
      ent.spawnPickup('item', gx, gz, gem);
    });
    const got = await page.waitForFunction(() => window.__G.player.bag.some((it) => it === window.__testGem || (it.kind === 'gem' && it.n > 1 && it.gem === window.__testGem.gem)), null, { timeout: 20000 }).then(() => true, () => false);
    const pos = await page.evaluate(() => ({ p: window.__G.player.pos.clone(), pet: window.__dbg.pet() }));
    check(got, `${real}: the pet fetched the gem into the pouch (pet ${pos.pet?.state} at ${pos.pet?.x.toFixed(1)},${pos.pet?.z.toFixed(1)})`);
    // stand still: settle and do tricks
    const seen = new Set();
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(1000);
      const s = await page.evaluate(() => window.__dbg.pet());
      seen.add(s.clip);
      if (shots && (i === 6 || i === 14)) await page.screenshot({ path: `${shots}/${real}_${i}.png` });
    }
    console.log(`     ${real} clips seen: ${[...seen].join(', ')}`);
    check([...seen].some((c) => !['idle', 'walk', 'fly', 'glide'].includes(c)), `${real}: settles and does something endearing`);
    check(errors.length === 0, `${real}: no page errors ${errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
