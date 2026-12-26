#!/usr/bin/env node
// Regression: the Archon's staged opening (js/opening.js, ADR 0120). It plays in full the first time and one press skips
// it from then on; nobody is hurt; the loot of the other halls comes along (a full bag: into the sanctum); afterwards only
// the sanctum is left to walk on and the camera is back in the play view; the test "Seraphfall" goes without it.
//   node tools/regress/archon-opening.mjs [root] [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')), shots = process.argv[3];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 60000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
// depth 8 with loot in another hall, then the hero in the sanctum's gate
async function enter({ full = false, skipForm = false } = {}) {
  await page.evaluate(() => window.__dbg.goto(8));
  await until(() => window.__G.mode === 'play' && window.__G.boss?.model?.rigged);
  await page.evaluate(async ({ full, skipForm }) => {
    const E = await import('./js/entities.js'), D = await import('./js/data.js'), G = window.__G, p = G.player, map = G.map;
    const s = map.rooms[map.start], r = map.rooms[G.boss.room];
    p.bag = p.bag.filter((x) => x.kind === 'gem');
    const gear = (n) => ({ ...D.makeWeapon('bow', 5, { roll: 1, name: n }) });
    if (full) while (D.gearCount(p.bag) < D.PLAYER.bagSize) p.bag.push(gear('Filler'));
    const put = (it) => { const pk = E.spawnPickup('item', s.cx, s.cy, it, true); pk.landed = true; pk.h = 0; return pk; };
    put(gear('Left behind')); put(gear('Thrown away')).discarded = true;
    G.boss.skipForm = skipForm; map.doorsOpen = true;
    const [dx, dy] = map.doorTiles[Math.floor(map.doorTiles.length / 2)];
    p.pos.set(Math.max(r.x, Math.min(r.x + r.w - 1, dx)), 0, Math.max(r.y, Math.min(r.y + r.h - 1, dy)));
    window.__hp = p.hp;
  }, { full, skipForm });
}
const after = () => page.evaluate(async () => {
  const D = await import('./js/dungeon.js'), G = window.__G, p = G.player, map = G.map, r = G.boss.room, cam = G.camera;
  let out = 0, inside = 0; for (let i = 0; i < map.grid.length; i++) if (D.walkable(i % map.W, Math.floor(i / map.W))) { if (map.roomId[i] === r) inside++; else out++; }
  const hx = p.pos.x, hz = p.pos.z; for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { for (let i = 0; i < 300; i++) D.moveCircle(p, x * 0.2, z * 0.2); if (D.roomAt(p.pos.x, p.pos.z) !== r) out += 1000; p.pos.x = hx; p.pos.z = hz; }
  const names = p.bag.map((x) => x.name), floor = G.pickups.filter((q) => q.kind === 'item').map((q) => [q.item.name, D.roomAt(q.x, q.z) === r]);
  return { out, inside, foesOut: G.enemies.filter((e) => D.roomAt(e.pos.x, e.pos.z) !== r).length, zoom: cam.zoom, fog: G.scene.fog.near, dist: cam.position.distanceTo(p.pos), names, floor,
    hud: document.body.classList.contains('opening'), radiant: G._radiant, open: G._openView, hp: p.hp, active: G.boss.active, bossHp: G.boss.hp === G.boss.maxHp };
});
const same = (f, what) => {
  check(f.inside > 100 && f.out === 0, `${what}: only the sanctum can be walked on, the hero can't leave it (${f.inside} tiles, ${f.out} outside)`);
  check(!f.foesOut && f.active && f.bossHp && !f.hud, `${what}: the fight is on, no foe left outside, the HUD is back`);
  check(f.zoom === 1 && f.fog === 26 && f.open === 0 && f.radiant > 0.5, `${what}: camera and fog as in play, the sky stays radiant`);
};
try {
  // what sounds in the scene: [length of the clip, loudness, second of the scene]
  await page.addInitScript(() => { window.__played = []; const c = AudioNode.prototype.connect, s = AudioBufferSourceNode.prototype.start; AudioNode.prototype.connect = function (n, ...a) { this._to = n; return c.call(this, n, ...a); }; AudioBufferSourceNode.prototype.start = function (...a) { const t = window.__opening?.state()?.t; if (t !== undefined && this.buffer) window.__played.push([this.buffer.duration, this._to?.gain?.value ?? 1, t]); return s.apply(this, a); }; });
  const rubble = () => page.evaluate(() => { const O = window.__opening.OPENING, p = window.__played.map(([d, g, t]) => [d, g, t - O.light]); window.__played = []; return { fall: p.filter(([d]) => Math.abs(d - 7.5) < 0.12).map((x) => x[2]), slabs: p.filter(([d]) => Math.abs(d - 2.6) < 0.12).map(([, g, t]) => [+t.toFixed(2), +g.toFixed(2)]), hero: O.hero }; });
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow')); await until(() => window.__G.mode === 'play');
  await page.evaluate(() => { document.getElementById('title').classList.remove('show'); });
  // the first time: in full, under the Darkness omen, a press does nothing
  await enter(); await page.evaluate(() => window.__dbg.mods('darkness', 'frenzy')); await until(() => window.__G.mode === 'opening'); const t0 = Date.now();
  const hit = await page.evaluate(async () => { const E = await import('./js/entities.js'), G = window.__G, h = G.player.hp; E.damagePlayer(50, G.boss.pos.x, G.boss.pos.z); return G.player.hp - h; });
  check(hit === 0, 'the hero cannot be hurt during the scene');
  await until(() => window.__opening.state()?.t > 1.5); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__G.mode === 'opening' && !window.__opening.state().seen), 'the first time a press does not skip it');
  await until(() => window.__opening.state()?.t > 9.7);
  const q = await page.evaluate(() => { const w = [...document.querySelectorAll('#opening .oq span')], r = document.querySelector('#opening .oq').getBoundingClientRect(); return { text: w.map((x) => x.textContent).join(' '), on: w.every((x) => +getComputedStyle(x).opacity > 0.95), mid: (r.top + r.bottom) / 2 / innerHeight, font: document.fonts.check('40px "IM Fell English"'), dark: +document.querySelector('#opening .od').style.opacity }; });
  check(q.text === '“It is older than you can even imagine, mortal.”' && q.on && Math.abs(q.mid - 0.5) < 0.03 && q.font && q.dark > 0.98, `the quotation stands in the middle of the dark ${JSON.stringify(q)}`); await shot('opening-dark');
  await until(() => window.__opening.state()?.t > 15); const wide = await page.evaluate(() => window.__G.camera.zoom);
  check(await page.evaluate(() => window.__G.skyDim === 0 && window.__G.mods.length === 2), 'the Darkness omen does not dim the light'); await shot('opening-wide');
  check(wide < 0.35, `the camera is far out while heaven falls (zoom ${wide.toFixed(2)})`);
  await until(() => window.__G.mode === 'play' && window.__G.boss.active); const len = (Date.now() - t0) / 1000;
  const over = await page.evaluate(() => [window.__G.mods.length, document.getElementById('toasts').textContent]); const a = await after(); same(a, 'watched'); await shot('opening-after');
  check(over[0] === 0 && /silences every omen/.test(over[1]) && /One find/.test(over[1]), `the omens end with the fight, and the hero reads what came along (${over[1]})`);
  check(len > 18 && len < 40, `it took ${len.toFixed(1)} s`);
  check(a.names.includes('Left behind') && !a.names.includes('Thrown away') && !a.floor.length, `the loot of the other halls is in the bag, what was thrown away is not (${a.names.filter((x) => x).join(', ')})`);
  const n = await rubble(); check(n.fall.length === 1 && n.fall[0] > 0.5 && n.fall[0] < 1.5 && n.slabs.length >= 4, `heaven falls apart audibly, hall by hall ${JSON.stringify(n)}`);
  check(n.slabs.every(([t, g]) => t < n.hero + 0.4 && (t < n.hero - 0.7 || g < 0.5)), 'and the hero can be heard over the last of it');
  // again, with a full bag: one press
  await enter({ full: true }); await until(() => window.__opening.state()?.t > 1); 
  check(await page.evaluate(() => window.__opening.state().seen && +document.querySelector('#opening .osk').style.opacity > 0), 'the second time it offers to be skipped');
  await page.keyboard.press('Enter'); await until(() => window.__G.mode === 'play' && window.__G.boss.active, null, 5000);
  const m = await rubble(); check(!m.fall.length && !m.slabs.length, 'skipped, nothing crumbles');
  const b = await after(); same(b, 'skipped');
  check(b.floor.some(([n, inn]) => n === 'Left behind' && inn) && !b.names.includes('Left behind'), `bag full: the find lies in the sanctum ${JSON.stringify(b.floor)}`);
  // a new depth is whole again
  await page.evaluate(() => window.__dbg.goto(8)); await until(() => window.__G.mode === 'play');
  check(await page.evaluate(() => !window.__G.map.left && !window.__G._radiant && !window.__opening.state()), 'a new try starts with a whole heaven');
  await enter({ skipForm: true }); await until(() => window.__G.boss.active, null, 8000);
  check(await page.evaluate(() => !window.__opening.state() && window.__G.mode === 'play' && window.__G.boss.transT !== undefined), 'the test "Seraphfall" begins without the opening');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
