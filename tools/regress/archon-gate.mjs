#!/usr/bin/env node
// Regression: whoever falls to the Archon rises right before his gate (ADR 0133). A normal run comes to the gate nearly
// dead, opens it, falls in form 1 (after the staged opening tore the halls down), rises, falls as Seraphfall sings, rises
// again, reloads out of a death. The depth, the omens, the fight and its songs start over. Hardcore still ends.
//   node tools/regress/archon-gate.mjs [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')), shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
// with ranges: without them the browser can't rewind a song
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html')); let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  const h = { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'accept-ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (!m) { res.writeHead(200, h); res.end(body); return; }
  const a = +m[1], b = m[2] ? +m[2] : body.length - 1; res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${body.length}` }); res.end(body.subarray(a, b + 1));
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0; const errors = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
// the hero `d` metres before the gate, outside the sanctum
const stand = (d) => page.evaluate(async (d) => {
  const D = await import('./js/dungeon.js'), G = window.__G, map = G.map, W = map.W, b = G.boss, [dx, dy] = map.doorTiles[Math.floor(map.doorTiles.length / 2)];
  let at = null; const far = Math.hypot(dx - b.pos.x, dy - b.pos.z);
  for (let i = 0; i < map.grid.length; i++) {
    const x = i % W, z = Math.floor(i / W); if (!D.walkable(x, z) || map.doorSet.has(i) || map.roomId[i] === b.room || Math.hypot(x - b.pos.x, z - b.pos.z) < far) continue;
    const near = Math.min(...G.doors.map((o) => Math.hypot(x - o.x, z - o.z))), k = Math.abs(near - d); if (!at || k < at.k) at = { x, z, k };
  }
  G.player.pos.set(at.x, 0, at.z); G.player.iframes = 99;
}, d);
const calm = () => page.evaluate(() => { for (const e of window.__G.enemies) if (!e.isBoss) { e.active = false; e.speed = 0; e.dmg = 0; } window.__G.hunt = { t: Infinity }; });
const state = () => page.evaluate(async () => {
  const D = await import('./js/dungeon.js'), A = await import('./js/audio.js'), G = window.__G, p = G.player, b = G.boss, map = G.map;
  let out = 0; for (let i = 0; i < map.grid.length; i++) if (map.roomId[i] !== b.room && D.walkable(i % map.W, Math.floor(i / map.W))) out++;
  return { L: G.level, mode: G.mode, gate: +Math.min(...G.doors.map((d) => Math.hypot(p.pos.x - d.x, p.pos.z - d.z))).toFixed(2), inSanctum: D.roomAt(p.pos.x, p.pos.z) === b.room, open: map.doorsOpen, key: G.keyHeld,
    hp: p.hp / p.stats.maxHp, mana: p.mana / p.stats.maxMana, form: b.form, active: b.active, opened: !!b.opened, bossHp: b.hp / b.maxHp, fight: G.bossActive, trans: b.transT !== undefined, dark: G._bossDark, radiant: G._radiant || 0,
    out, foes: G.enemies.filter((e) => !e.isBoss && !e.dead).length, mods: G.mods.length, dust: G.run.dust, deaths: G.run.deaths || 0, track: A.currentTrack(), song: A.trackPos('boss').t, cpGate: window.__save.cpGate(), cp: window.__save.cpDepth(), toasts: document.getElementById('toasts').textContent };
});
const enter = async () => { // through the gate into the sanctum, the opening skipped
  await page.evaluate(() => { const G = window.__G, r = G.map.rooms[G.boss.room], [dx, dy] = G.map.doorTiles[0]; G.player.pos.set(Math.max(r.x, Math.min(r.x + r.w - 1, dx)), 0, Math.max(r.y, Math.min(r.y + r.h - 1, dy))); });
  await until(() => window.__opening.state()?.t > 0.5); await page.evaluate(() => window.__opening.end());
  await until(() => window.__G.mode === 'play' && window.__G.boss.active);
};
const die = () => page.evaluate(() => { const p = window.__G.player; p.hp = 0; p.dead = true; p.deadT = 0; });
const rise = async () => {
  await until(() => window.__G.mode === 'dead'); await until(() => !window.__pm.revealing());
  const hint = await page.evaluate(() => document.getElementById('deadHint').textContent);
  await page.keyboard.press('Enter'); await until(() => window.__G.mode === 'play' && window.__G.player && !window.__G.player.dead); await calm();
  return hint;
};
const risen = (s, before, what) => {
  check(s.L === 8 && s.gate < 1.9 && !s.inSanctum, `${what}: risen right before the gate (${s.gate} m)`);
  check(s.hp === 1 && s.mana === 1, `${what}: at full life and mana`);
  check(s.form === 1 && !s.active && !s.opened && !s.fight && s.bossHp === 1 && !s.trans && !s.dark && !s.radiant, `${what}: the Archon waits in his first form, unhurt`);
  check(s.out === before.out && s.foes === before.foes && s.mods === before.mods && s.dust === before.dust, `${what}: halls, foes, omens and dust as they were at the gate (${s.out} tiles, ${s.foes} foes, ${s.mods} omens, ${s.dust} dust)`);
  check(s.track === 'heaven', `${what}: heaven's music plays`);
};
try {
  const url = `http://localhost:${server.address().port}/?dev=1&wisp=off&pet=off`;
  await page.goto(url);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow')); await until(() => window.__G.mode === 'play');
  await page.evaluate(() => { document.getElementById('title').classList.remove('show'); window.__dbg.goto(8, 4242); window.__save.checkpoint(true); window.__save.now(); });
  await until(() => window.__G.boss?.model?.rigged); await calm();
  let s = await state(); check(s.cp === 8 && !s.cpGate, 'arriving on depth 8 keeps its start');
  // at the gate without the key: nothing; with it, nearly dead: the checkpoint, then the gate opens
  await stand(1.2); await page.waitForTimeout(600); check(!(await state()).cpGate, 'without the key the gate keeps nothing');
  await stand(5); await page.waitForTimeout(400);
  await page.evaluate(() => { const G = window.__G, e = G.enemies.findIndex((x) => !x.isBoss); window.__dbg.kill?.(); G.keyHeld = true; G.player.hp = 3; G.player.mana = 1; window.__dbg.dust(111); return e; });
  await page.waitForTimeout(400); check(!(await state()).cpGate, 'nor five metres away');
  await stand(1.2); await until(() => window.__G.map.doorsOpen); s = await state(); await shot('gate');
  check(s.cpGate && /point of no return/.test(s.toasts), 'before the gate with the key the run is kept, and the hero reads it');
  // opened, away, and back with more: the later visit counts
  await stand(6); await page.waitForTimeout(400); await page.evaluate(() => window.__dbg.dust(222)); await stand(1.2); await page.waitForTimeout(500);
  const before = await state(); check(before.dust >= 333, `back at the open gate with more dust (${before.dust})`);
  await enter(); s = await state(); check(s.fight && s.out === 0 && s.mods === 0 && s.track === 'boss', 'the fight is on, the halls outside are gone, the omens silent');
  await page.waitForTimeout(5000); const played = (await state()).song;
  await page.evaluate(() => { window.__G.boss.hp *= 0.5; window.__dbg.dust(1000); }); await die();
  const hint = await rise(); await shot('risen'); s = await state();
  check(/right before the Archon’s gate/.test(hint) && /last stood there/.test(hint), `the death screen says where (${hint.slice(0, 70)})`);
  risen(s, before, 'first try'); check(s.deaths === 1, 'one death on record');
  await until(() => window.__G.map.doorsOpen); check(true, 'the gate opens again');
  // the second try, into Seraphfall
  await page.waitForTimeout(3500); await enter(); const song = (await state()).song;
  check(played > 6 && song < 5, `the song starts from the top (${played.toFixed(1)} s played, now at ${song.toFixed(1)} s)`);
  await page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; b.shield = 0; b.hp = 1; E.damageEnemy(b, 50, 'myth'); });
  await until(async () => (await import('./js/audio.js')).currentTrack() === 'bossdark' && window.__G.boss.form === 2 && window.__G._bossDark > 0.5); await page.waitForTimeout(1500);
  await die(); await rise(); s = await state(); risen(s, before, 'fallen to Seraphfall'); check(s.deaths === 2, 'two deaths on record');
  // a reload out of a death lands at the gate too
  await page.waitForTimeout(1000); await enter(); await die(); await page.waitForTimeout(500); await page.reload();
  await until(() => window.__G?.player && window.__G.mode === 'pause'); s = await state(); risen(s, before, 'reloaded'); check(s.deaths === 3, 'three deaths on record');
  // the dev tools' restart still means the depth's start
  const back = await page.evaluate(() => { window.__tools.restart(8); return window.__G.run.dust; }); s = await state();
  check(s.gate > 5 && !s.key && !s.open && back < 111, `F7 restarts the depth from its start (${s.gate} m from the gate, ${back} dust)`);
  // Hardcore: one life
  await calm(); await page.evaluate(() => { window.__G.run.hardcore = true; window.__G.keyHeld = true; }); await stand(1.2); await until(() => window.__G.map.doorsOpen);
  s = await state(); check(!/point of no return/.test(s.toasts), 'Hardcore is promised nothing');
  await enter(); await die(); await until(() => window.__G.mode === 'dead');
  check(await page.evaluate(() => !window.__save.load() && !window.__save.hasCp()), 'a Hardcore death ends the run');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); fail++; console.log(JSON.stringify(await state().catch(() => null))); }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
