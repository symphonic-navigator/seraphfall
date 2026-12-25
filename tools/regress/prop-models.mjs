#!/usr/bin/env node
// Smoke test: no plain placeholder shapes (ADR 0127). Every boss prop shows its generated model, the snare trap comes
// apart into a bed and two jaws, the bars of a gate all point along its opening, town and pillars use their models.
//   node tools/regress/prop-models.mjs   (about a minute; serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&nosave&mods=off`);
await page.waitForFunction(() => window.__G?.mode === 'title' && window.__dbg, null, { timeout: 90000 });
const r = await page.evaluate(async () => {
  const A = await import('./js/assets.js'), U = await import('./js/uniquefx.js'), D = await import('./js/dungeon.js'), T = await import('./js/trap.js'), { UNIQUE_IDS } = await import('./js/uniques.js');
  await A.loadAssets();
  // which models hang in an object: a clone shares its geometry with the template
  const geos = (o) => { const s = new Set(); o.traverse((m) => { if (m.isMesh) s.add(m.geometry.uuid); }); return s; };
  const has = (o, name) => { const m = A.getModel(name, 1); if (!m) return false; const s = geos(o); return [...geos(m)].every((g) => s.has(g)); };
  UNIQUE_IDS.forEach(U.fetchBossProps);
  const want = { cradle: 'boss_cradle', candle: 'boss_candles', quench: 'boss_quench', grave: 'boss_grave', egg: 'boss_pod', mound: 'boss_mound', lantern: 'prop_lantern' }, made = {};
  for (const k in want) { made[k] = U.PROPS[k](); await A.loadModel(want[k]); }
  made.angel = U.PROPS.lantern(0xe8f0ff); await A.loadModel('boss_angel_lantern'); await new Promise((q) => setTimeout(q, 50));
  want.angel = 'boss_angel_lantern';
  const boss = Object.keys(want).filter((k) => !has(made[k], want[k]));
  window.__dbg.run('bow'); for (let i = 0; i < 400 && window.__G.mode !== 'play'; i++) await new Promise((q) => setTimeout(q, 100));
  const G = window.__G, gates = [], pillars = [];
  for (const [L, seed] of [[3, 11], [4, 222], [5, 33], [7, 44]]) {
    window.__dbg.goto(L, seed);
    const m = G.map, set = new Set(m.doorTiles.map(String)), W = D.W;
    const bars = []; G.levelGroup.traverse((o) => { if (has1(o, 'prop_gate')) bars.push(o); });
    // the panel's long side runs along the neighbours that belong to the same mouth
    for (const [i, b] of bars.entries()) {
      const [x, y] = m.doorTiles[i], alongX = Math.abs(Math.sin(b.rotation.y)) > 0.5;
      if ((set.has(`${x + 1},${y}`) || set.has(`${x - 1},${y}`)) && !alongX) gates.push([L, x, y]);
      if ((set.has(`${x},${y + 1}`) || set.has(`${x},${y - 1}`)) && alongX) gates.push([L, x, y]);
    }
    if (bars.length !== m.doorTiles.length) gates.push([L, bars.length, m.doorTiles.length]);
    if (L < 7 && G.built.pillars.length && !has(G.levelGroup, L < 5 ? 'pillar_cellar' : 'pillar_hell')) pillars.push(L);
  }
  // the topmost object that holds the gate model
  function has1(o, name) { return o.userData?.dims && has(o, name); }
  G.traps = []; G.player.trapCd = 0; G.player.mana = 999; for (const e of G.enemies) e.dead = true; T.placeTrap();
  const tris = (o) => { let n = 0; o.traverse((q) => { if (q.isMesh && q.geometry.index) n += q.geometry.index.count / 3; }); return n; };
  const t = G.traps[0].mesh, jaws = t.jaws.map(tris), bed = tris(t.g) - jaws[0] - jaws[1];
  window.__dbg.town(); for (let i = 0; i < 100 && !has(G.levelGroup, 'town_fountain'); i++) await new Promise((q) => setTimeout(q, 100));
  const town = ['town_fountain', 'town_altar', 'town_campfire', 'town_tree', 'town_lamp'].filter((n) => !has(G.levelGroup, n));
  return { boss, gates, pillars, jaws, bed, town, hand: !!A.getModel('prop_hand'), crown: !!A.getModel('prop_crown'), shrooms: !!A.getModel('prop_mushrooms') };
});
check(!r.boss.length, `every boss prop shows its model (${r.boss.join() || 'all'})`);
check(!r.gates.length, `every gate tile has the model, its bars along the opening (${JSON.stringify(r.gates)})`);
check(!r.pillars.length, `cellar and hell pillars are models (${r.pillars.join() || 'all'})`);
check(r.bed > 100 && Math.min(...r.jaws) > 100 && Math.abs(r.jaws[0] - r.jaws[1]) < 0.25 * r.jaws[0], `the trap is cut into a bed and two like jaws (${r.bed} / ${r.jaws.join(' / ')} triangles)`);
check(!r.town.length, `the town uses its models (${r.town.join() || 'all'})`);
check(r.hand && r.crown && r.shrooms, 'hand, crown and mushrooms are loaded');
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
