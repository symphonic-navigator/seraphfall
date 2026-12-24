#!/usr/bin/env node
// Regression: the swift stride (js/stride.js, ADR 0102). Out of danger the hero walks 75 % faster (never above STRIDE.cap) with a faint trail
// and the pet keeps up; an alerted foe, a sleeping foe in sight, an attack and the threshold of a new room bring the
// normal pace back at once, and a foe at the edge of the range does not make the pace flicker.
//   node tools/regress/stride.mjs [shot_dir] [root]          (serves the repo itself, or another build; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const shots = process.argv[2], root = path.resolve(process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: shots ? { width: 1280, height: 720 } : { width: 480, height: 270 }, deviceScaleFactor: shots ? 2 : 1 });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 100 });
const gameTime = async (s) => { const t = await page.evaluate(() => window.__G.time); await until((x) => window.__G.time > x, t + s); };
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow', 'archer'));
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
  await until(() => window.__G.mode === 'play' && window.__G.player.model.rig);
  // drawing in software is slow and this is about movement: only the picture is really drawn
  await page.evaluate(() => { const r = window.__G.renderer; window.__draw = r.render; r.render = () => {}; });

  // ---- the threshold of a new room, before anything else is touched: walk in from its door
  const edge = await page.evaluate(async () => {
    const G = window.__G, D = await import('./js/dungeon.js'), S = await import('./js/stride.js');
    G.god = true; window.__D = D; window.__S = S;
    const { stickToWorld } = await import('./js/input.js').then(async (m) => (m.stickToWorld ? m : import('./js/entities.js'))).catch(() => ({}));
    // a stretch of 9 m of open corridor that ends inside a room nobody entered, foes asleep in it
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let x = 2; x < D.W - 2; x++) for (let z = 2; z < D.H - 2; z++) {
      const id = D.roomAt(x, z), r = G.map.rooms[id];
      if (!r || r.activated || !r.enemies?.some((e) => !e.dead) || D.roomAt(x - dx, z - dz) >= 0) continue;
      let ok = true;
      for (let d = 0; d <= 8 && ok; d += 0.5) { const q = [x - dx * d, z - dz * d]; ok = D.freeAt(q[0], q[1], 0.4) && (d < 1 || D.roomAt(q[0], q[1]) < 0); }
      if (ok) return { x: x - dx * 8, z: z - dz * 8, dx, dz, id };
    }
    return null;
  });
  if (!edge) console.log('note: no straight corridor of 8 m into a new room on this depth, threshold not checked');
  else {
    const r = await page.evaluate(async ({ x, z, dx, dz, id }) => {
      const G = window.__G, S = window.__S, p = G.player, room = G.map.rooms[id];
      const keep = G.enemies.slice(); G.enemies.length = 0; // nobody wakes: this is about the threshold alone
      p.pos.x = x; p.pos.z = z; p.stride = 1; p.strideWait = 0;
      let at = null, n = 0;
      while (!room.activated && D(p) && n++ < 900) { S.updateStride(p, 1 / 60, dx, dz, 1, false); const v = 5.94 * S.strideMul(p) / 60; p.pos.x += dx * v; p.pos.z += dz * v; at = S.strideMul(p); }
      G.enemies.push(...keep);
      return { at, n };
      function D(q) { return window.__D.roomAt(q.pos.x, q.pos.z) !== id; }
    }, edge);
    check(r.at === 1, `normal pace on the threshold of a new room (x${r.at?.toFixed(2)} after ${(r.n / 60).toFixed(1)} s)`);
  }

  // ---- an empty depth, a long straight line for the D key
  const line = await page.evaluate(async () => {
    const G = window.__G, D = window.__D, p = G.player;
    window.__dbg.killRoom?.(); for (const e of G.enemies) { e.dead = true; if (e.model?.group) e.model.group.visible = false; } G.enemies.length = 0;
    for (const r of G.map.rooms) { r.activated = true; r.enemies = []; }
    const a = { x: p.pos.x, z: p.pos.z };
    window.__moved = a; return a;
  });
  await page.keyboard.down('d'); await gameTime(0.4);
  const dir = await page.evaluate(() => { const p = window.__G.player; return { x: Math.sin(p.face), z: Math.cos(p.face) }; });
  await page.evaluate((dir) => {
    const G = window.__G, D = window.__D, p = G.player; let best = { n: 0 };
    for (let x = 1; x < D.W - 1; x++) for (let z = 1; z < D.H - 1; z++) {
      if (!D.freeAt(x, z, 0.6)) continue;
      const o = { pos: { x, z }, r: p.r + 0.05 }; let n = 0; // a stand-in hero walks it: crates and chests are in the way too
      while (n < 200) { D.moveCircle(o, dir.x * 0.5, dir.z * 0.5); if (Math.hypot(o.pos.x - x - dir.x * (n + 1) * 0.5, o.pos.z - z - dir.z * (n + 1) * 0.5) > 0.05) break; n++; }
      if (n > best.n) best = { n, x, z };
    }
    // sampler: every frame the pace, the pet's distance and the images; the hero goes back to the start of the line at its end
    window.__s = []; let last = { t: G.time, x: p.pos.x, z: p.pos.z };
    const petFar = () => { const c = window.__dbg.pet(); return c ? Math.hypot(c.x - p.pos.x, c.z - p.pos.z) : null; };
    const tick = () => {
      const dt = G.time - last.t;
      if (dt > 0) { const v = Math.hypot(p.pos.x - last.x, p.pos.z - last.z) / dt; window.__s.push({ t: G.time, v: v / p.stats.speed, k: p.stride, pet: petFar() }); }
      if (Math.hypot(p.pos.x - best.x, p.pos.z - best.z) > best.n * 0.5 - 1) { p.pos.x = best.x; p.pos.z = best.z; }
      last = { t: G.time, x: p.pos.x, z: p.pos.z }; requestAnimationFrame(tick);
    };
    p.pos.x = best.x; p.pos.z = best.z; window.__line = best; window.__dir = dir; tick();
  }, dir);
  const since = () => page.evaluate(() => { const s = window.__s; window.__s = []; return s; });
  const pace = () => page.evaluate(() => window.__G.player.stride);
  await gameTime(2.6);
  let s = await since();
  const top = Math.max(...s.slice(-8).map((o) => o.v));
  check(Math.abs(top - 1.75) < 0.06, `walks at x${top.toFixed(2)} out of danger`);
  if (Math.abs(top - 1.75) >= 0.06) console.log('    ', await page.evaluate(() => { const G = window.__G, p = G.player; return JSON.stringify({ mode: G.mode, line: window.__line, dir: window.__dir, pos: p.pos, k: p.stride, wait: p.strideWait, combat: G.inCombat }); }));
  const ghosts = await page.evaluate(() => { let n = 0; window.__G.levelGroup.traverse((o) => { if (o.isMesh && o.visible && o.material?.blending === 2 && o.material.color?.getHex() === 0xa8c4ff && o.isSkinnedMesh) n++; }); return n; });
  check(ghosts > 0, `a trail follows (${ghosts} afterimage meshes)`);
  if (shots) { await page.evaluate(() => { window.__G.renderer.render = window.__draw; for (const id of ['title', 'titleScreen']) document.getElementById(id)?.classList.remove('show'); }); await gameTime(0.6); }
  if (shots) await page.screenshot({ path: path.join(shots, 'stride.png') });
  if (shots) await page.evaluate(() => { window.__G.renderer.render = () => {}; });

  // ---- an alerted foe comes within the portal's range
  const foe = (dist, active) => page.evaluate(async ({ dist, active }) => {
    const G = window.__G, ent = await import('./js/entities.js'), l = window.__line, d = window.__dir, p = G.player;
    p.pos.x = l.x; p.pos.z = l.z;
    const e = ent.spawnEnemy('warrior', l.x + d.x * dist, l.z + d.z * dist, null, G.biome.id, G.level); e.active = active; e.speed = 0; window.__foe = e; window.__t0 = G.time;
  }, { dist, active });
  const gone = () => page.evaluate(() => { const G = window.__G; G.enemies.length = 0; window.__foe.model.group.visible = false; G.player.lastHurtT = null; });
  const drop = async (what) => {
    await gameTime(0.5); const r = await page.evaluate(() => { const o = window.__s.find((q) => q.t >= window.__t0 && q.k === 0); return o ? o.t - window.__t0 : null; });
    check(r !== null && r <= 0.4, `${what}: back to normal pace after ${r?.toFixed(2)} s`);
  };
  const len = await page.evaluate(() => window.__line.n * 0.5);
  await foe(Math.min(15, len), true); await drop('an alerted foe'); await gone();
  await gameTime(0.8); check((await pace()) === 0, 'still normal pace right after the danger is gone');
  await gameTime(2); check((await pace()) === 1, 'then back to full stride');
  await foe(Math.min(9, len - 1), false); await drop('a sleeping foe in sight'); await gone();

  // ---- a foe that wavers around the edge of the range: no flicker
  await gameTime(2.4); await foe(15, true); await gameTime(0.4); await since();
  await page.evaluate(() => { const G = window.__G, e = window.__foe; window.__wob = setInterval(() => { const a = Math.floor(G.time / 0.5) % 2 ? 15 : 17; e.pos.x = G.player.pos.x + a; e.pos.z = G.player.pos.z; }, 5); });
  await gameTime(3); s = await since(); await page.evaluate(() => clearInterval(window.__wob));
  check(Math.max(...s.map((o) => o.k)) === 0, 'a foe in and out of range every half second: the pace stays normal'); await gone();

  // ---- running into a wall is not walking
  await gameTime(2.4); await page.evaluate(() => { const G = window.__G, l = window.__line; window.__n = l.n; const l0 = l.n * 0.5; l.n = 999; const p = G.player, d = l0 - 2; p.pos.x = l.x + window.__dir.x * d; p.pos.z = l.z + window.__dir.z * d; }); await gameTime(1.5);
  const wall = await page.evaluate(() => ({ k: +window.__G.player.stride.toFixed(2), x: +window.__G.player.pos.x.toFixed(2), x2: window.__s.slice(-5).map((o) => +o.v.toFixed(2)) }));
  check(wall.k < 0.2, `no stride while running into a wall (${JSON.stringify(wall)})`); await page.evaluate(() => { const l = window.__line, p = window.__G.player; l.n = window.__n; p.pos.x = l.x; p.pos.z = l.z; });

  // ---- an attack
  await gameTime(1.5); check((await pace()) === 1, 'full stride before the shot');
  await page.evaluate(() => { window.__t0 = window.__G.time; }); await page.keyboard.down('j'); await gameTime(0.5); const shot = await pace(); await page.keyboard.up('j');
  check(shot === 0, 'shooting: normal pace');

  // ---- the pet keeps up, the run log knows
  await gameTime(1.5); await page.evaluate(() => { const l = window.__line, p = window.__G.player; p.pos.x = l.x; p.pos.z = l.z; }); await since();
  await gameTime(Math.min(2, len / 9)); s = await since(); // one run down the line, no jump back in between
  check(s.at(-1).pet < 4, `the pet keeps up (${s.at(-1).pet?.toFixed(1)} m behind)`);
  const log = await page.evaluate(() => window.__runlog?.current()?.stride);
  check(log && log.t > 1 && Math.abs(log.saved / log.t - 0.75) < 0.09, `run log: ${JSON.stringify(log)}`);

  // ---- the speed limit: a hero so quick that the full stride would pass it
  await page.evaluate(() => { const G = window.__G, l = window.__line, p = G.player; p.stats.speed = 13; p.pos.x = l.x; p.pos.z = l.z; });
  await gameTime(0.5); await since(); await gameTime(0.5); s = await since();
  const vmax = Math.max(...s.filter((o) => o.v < 5).map((o) => o.v)) * 13; // the jump back to the start of the line does not count
  check(Math.abs(vmax - 16.4) < 0.3, `never faster than the limit (${vmax.toFixed(1)} m/s instead of ${(13 * 1.75).toFixed(1)})`);
  const book = await page.evaluate(async () => { const C = await import('./js/compendium.js'), b = document.body; C.openCompendium(); await new Promise((r) => setTimeout(r, 300)); return [...b.querySelectorAll('tr')].map((t) => t.textContent).filter((t) => /^(Swift stride|Speed limit)/.test(t)); });
  console.log('     ' + book.join('\n     ')); check(book.length === 2 && !/NaN|undefined/.test(book.join('')), 'the Compendium explains stride and limit');
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
