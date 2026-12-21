#!/usr/bin/env node
// Smoke test: wider pickup reach (ADR 0071). Gear dropped 2.2 m away glides in and is taken, gear 4.5 m away
// stays, a full bag leaves gear lying, and an item the hero drops does not fly straight back.
//   node tools/regress/pickup-reach.mjs   (serves the repo itself; needs playwright)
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
const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
try {
  await page.goto(url + '?nosave&wisp=off&pet=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(() => { const G = window.__G; window.__dbg.god(); for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; } });
  // drop a sword at distance d in a direction with walkable ground the whole way; returns the pickup
  const place = (d) => page.evaluate(async (d) => {
    const G = window.__G, ent = await import('./js/entities.js'), dg = await import('./js/dungeon.js'), data = await import('./js/data.js');
    const p = G.player.pos;
    for (let a = 0; a < 64; a++) {
      const ang = a / 64 * Math.PI * 2;
      let ok = true;
      for (let s = 0; s <= d + 0.8; s += 0.25) if (!dg.walkable(p.x + Math.cos(ang) * s, p.z + Math.sin(ang) * s)) { ok = false; break; }
      if (!ok) continue;
      const pk = ent.spawnPickup('item', p.x + Math.cos(ang) * d, p.z + Math.sin(ang) * d, data.makeWeapon('sword', 1), true);
      pk.x = p.x + Math.cos(ang) * d; pk.z = p.z + Math.sin(ang) * d; // no scatter
      window.__pk = pk; return true;
    }
    return false;
  }, d);
  // SwiftShader runs the game far below real time: wait for 3 s of game time on the pickup instead
  const settle = () => page.waitForFunction(() => !window.__G.pickups.includes(window.__pk) || window.__pk.t > 3, null, { timeout: 120000 });
  const onFloor = () => page.evaluate(() => window.__G.pickups.includes(window.__pk));

  check(await place(2.2), 'found open ground 2.2 m away');
  await settle();
  check(!(await onFloor()), 'gear 2.2 m away glided in and was taken');

  check(await place(4.5), 'found open ground 4.5 m away');
  await settle();
  check(await onFloor(), 'gear 4.5 m away stays on the floor');
  await page.evaluate(() => { const G = window.__G, pk = window.__pk; G.levelGroup.remove(pk.mesh); G.pickups.splice(G.pickups.indexOf(pk), 1); });

  // full bag: gear stays where it is
  await page.evaluate(async () => {
    const G = window.__G, data = await import('./js/data.js'), size = data.PLAYER.bagSize;
    window.__bag = [...G.player.bag];
    while (G.player.bag.filter((it) => it.kind !== 'gem').length < size) G.player.bag.push(data.makeWeapon('sword', 1));
  });
  check(await place(2.2), 'found open ground for the full-bag case');
  await settle();
  const d = await page.evaluate(() => Math.hypot(window.__pk.x - window.__G.player.pos.x, window.__pk.z - window.__G.player.pos.z));
  check((await onFloor()) && d > 2, `full bag: gear stays put (${d.toFixed(2)} m away)`);
  await page.evaluate(() => { const G = window.__G, pk = window.__pk; G.levelGroup.remove(pk.mesh); G.pickups.splice(G.pickups.indexOf(pk), 1); G.player.bag.length = 0; G.player.bag.push(...window.__bag); });

  // dropping an item: it does not come back while the hero stays near
  await page.evaluate(async () => { const ent = await import('./js/entities.js'), data = await import('./js/data.js'); window.__pk = ent.dropItem(data.makeWeapon('sword', 1)); });
  await settle();
  check(await onFloor(), 'a dropped item stays on the floor');
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
