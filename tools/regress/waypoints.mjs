#!/usr/bin/env node
// Regression: waypoint pillars (ADR 0084). One at the exit gate, one in the keybearer's hall, up to three at
// named elites spread over the depth; approach wakes the first two, the elite's death wakes the others; standing at
// an awake pillar out of combat opens the travel list, D-pad left/right picks, A / F travels; the depth record and
// the save keep the states; the full-screen map shows them.
//   node tools/regress/waypoints.mjs [shot_dir] [root]   (serves the repo itself; needs playwright, see tools/lab)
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

const sleep = (ms) => page.waitForTimeout(ms);
const pillars = () => page.evaluate(() => (window.__G.map.pillars || []).map((p) => ({ kind: p.kind, x: p.x, z: p.z, state: p.state, name: p.name })));
const listShown = () => page.evaluate(() => document.getElementById('wayp')?.classList.contains('show') || false);
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await sleep(2000);
  }
  await page.evaluate(() => window.__dbg.next());
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.map && !window.__G.map.isTown && window.__G.level >= 2, null, { timeout: 120000 });
  await sleep(1000);
  await page.evaluate(() => window.__dbg.god());
  const ps = await pillars();
  console.log('     pillars:', ps.map((p) => `${p.kind}@${p.x},${p.z}`).join(' '));
  check(ps.filter((p) => p.kind === 'exit').length === 1, 'one pillar at the exit gate');
  check(ps.filter((p) => p.kind === 'key').length === 1, 'one pillar in the keybearer\'s hall');
  const el = ps.filter((p) => p.kind === 'elite');
  check(el.length >= 1 && el.length <= 3, `1 to 3 elite pillars (${el.length})`);
  let minD = Infinity; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) minD = Math.min(minD, Math.hypot(ps[i].x - ps[j].x, ps[i].z - ps[j].z));
  const eliteMin = await page.evaluate(() => { const ps = window.__G.map.pillars, st = window.__G.map.rooms[window.__G.map.start]; let m = Infinity;
    for (const p of ps) if (p.kind === 'elite') for (const q of [{ x: st.cx, z: st.cy }, ...ps]) if (q !== p) m = Math.min(m, Math.hypot(p.x - q.x, p.z - q.z)); return m; });
  check(eliteMin >= 14, `elite pillars spread out (closest ${eliteMin.toFixed(1)} tiles)`);
  check(ps.every((p) => p.state === 0), 'all pillars start unseen');
  check(await page.evaluate(async () => { const d = await import('./js/dungeon.js'); return window.__G.map.pillars.every((p) => !d.walkable(p.x, p.z) && d.walkable(p.x, p.z + 1.3)); }), 'pillar tiles block, the arrival spot in front is open');
  check(await page.evaluate(() => window.__G.map.pillars.filter((p) => p.kind === 'elite').every((p) => p.e && p.e.named && !p.e.uber && p.e.pillar !== undefined)), 'each elite pillar belongs to a named (non-Uber) elite');
  // every biome has its own monument with runes and a crystal in the state's colour (ADR 0103)
  const look = await page.evaluate(async () => {
    const W = await import('./js/waypoints.js'), D = await import('./js/data.js'), out = {};
    for (let L = 1; L <= 8; L++) {
      const g = new window.__G.levelGroup.constructor(), map = { pillars: [{ kind: 'exit', x: 0, z: 0, state: 0 }, { kind: 'elite', x: 3, z: 0, state: 1 }, { kind: 'exit', x: 6, z: 0, state: 2 }] };
      W.buildWaypoints(map, g, [], D.biomeFor(L));
      const u = map.pillars.map((p) => p.mesh.userData);
      out[L] = { biome: u[0].biome, model: u.every((x) => x.model && x.runes.length > 0), mats: new Set(u.map((x) => x.runes[0]?.mesh.material.uuid)).size, light: u.map((x) => x.lightMul).join('') };
    }
    return out;
  });
  check(Object.values(look).map((l) => l.biome).join(' ') === 'forest forest cellar cellar hell hell heaven heaven' && Object.values(look).every((l) => l.model), 'each biome has its own pillar model, with runes');
  check(Object.values(look).every((l) => l.mats === 3 && l.light === '001'), 'asleep, waiting and awake pillars look different; only awake ones give light');
  // approach wakes the exit and keybearer pillars
  const near = (k) => page.evaluate((k) => { const p = window.__G.map.pillars.find((q) => q.kind === k); window.__G.player.pos.x = p.x; window.__G.player.pos.z = p.z + 4; }, k);
  await near('exit'); await sleep(600);
  await near('key'); await sleep(600);
  const s1 = await pillars();
  check(s1.find((p) => p.kind === 'exit').state === 2 && s1.find((p) => p.kind === 'key').state === 2, 'approaching wakes the exit and keybearer pillars');
  // an elite pillar only wakes when its elite falls
  await page.evaluate(() => { const p = window.__G.map.pillars.find((q) => q.kind === 'elite'); window.__G.player.pos.x = p.x; window.__G.player.pos.z = p.z + 4; });
  await sleep(600);
  check((await pillars()).find((p) => p.kind === 'elite').state === 1, 'an elite pillar seen up close stays dormant');
  // a fight silences the pillar: the list shows, but only the reason
  await page.evaluate(() => { const p = window.__G.map.pillars.find((q) => q.kind === 'exit'); window.__G.player.pos.x = p.x; window.__G.player.pos.z = p.z + 1.3; window.__G.player.lastHurtT = window.__G.time; });
  await sleep(300);
  check(await listShown() && /Foes are near/.test(await page.evaluate(() => document.getElementById('wayp').textContent)), 'in combat the waypoint stays silent and says why');
  await page.evaluate(() => window.__dbg.killRoom()); await sleep(2200);
  const s2 = await pillars();
  check(s2.filter((p) => p.kind === 'elite').every((p) => p.state === 2), 'slaying the elites wakes their pillars');
  // travel: stand at the exit pillar, pick the next one, F
  await page.evaluate(() => { window.__G.player.lastHurtT = -99; for (const e of window.__G.enemies) e.active = false; });
  // all those kills can bring a level-up, whose choice opens once it is calm (ADR 0075): take it, it pauses the game
  for (let i = 0; i < 40 && !(await listShown()); i++) {
    if (await page.evaluate(() => window.__G.mode === 'levelup')) await page.keyboard.press('Enter');
    await sleep(250);
  }
  if (!(await listShown())) console.log('     state:', await page.evaluate(() => JSON.stringify({ mode: window.__G.mode, calm: !window.__G.inCombat, hurt: window.__G.time - window.__G.player.lastHurtT })));
  check(await listShown(), 'standing at an awake pillar out of combat opens the travel list by itself');
  const entries = await page.evaluate(() => [...document.querySelectorAll('#wayp .wpc')].map((c) => c.textContent));
  check(entries.length === s2.length - 1, `the list holds every other awake pillar (${entries.join(', ')})`);
  if (shots) await page.screenshot({ path: path.join(shots, 'waypoint-list.png'), timeout: 180000 });
  await page.keyboard.press('ArrowRight'); await sleep(250);
  const target = await page.evaluate(() => { const i = +document.querySelector('#wayp .wpc.sel').dataset.i; const p = window.__G.map.pillars[i]; return { x: p.x, z: p.z, kind: p.kind }; });
  await page.keyboard.press('KeyF'); await sleep(1500);
  const at = await page.evaluate(() => ({ x: window.__G.player.pos.x, z: window.__G.player.pos.z, mode: window.__G.mode }));
  check(at.mode === 'play' && Math.hypot(at.x - target.x, at.z - target.z - 1.3) < 0.3, `F travels to the picked pillar (${target.kind})`);
  // the full-screen map draws them
  await page.keyboard.press('KeyN'); await sleep(700);
  if (shots) await page.screenshot({ path: path.join(shots, 'waypoint-bigmap.png'), timeout: 180000 });
  const legend = await page.evaluate(() => window.__G.bigmap);
  check(legend, 'map opens with the pillars on it');
  await page.keyboard.press('KeyN'); await sleep(400);
  // the save string and the depth record keep the states
  const rec = await page.evaluate(async () => (await import('./js/save.js')).depthRecord().depth.pillars);
  check(rec === s2.map(() => '2').join(''), `the depth record keeps the states (${rec})`);
  const before = await pillars();
  await page.evaluate(() => window.__dbg.next()); await sleep(1500);
  await page.evaluate(() => { window.__G.stairsArmed = true; window.__dbg.up(); }); await sleep(4000);
  const after = await pillars();
  check(JSON.stringify(after.map(({ name, ...p }) => p)) === JSON.stringify(before.map(({ name, ...p }) => p)), 'walking back up finds the same pillars, still awake');
} catch (e) { console.log('FAIL', e.message); fail++; }
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
