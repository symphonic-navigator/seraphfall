#!/usr/bin/env node
// Regression: nothing gets through the sealed gate of the stairs hall (2026-12-24 playtest: the crowned guardian
// behind the bars could be shot from outside, without the key). Puts a foe behind the closed gate and the hero in
// front of it, on several depths and gate directions, and checks at 60, 30 and 20 fps that no arrow, bolt or burst
// hurts it, nor Resonance blast and chain, Arcane Nova style blows, the snare trap; nor the foe the hero. Then
// opens the gate and checks that the same shots land.
//   node tools/regress/gate-shots.mjs        (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
try {
  await page.goto(url + '?nosave&wisp=off&pet=off&mods=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  const tally = {}, dirs = new Set();
  for (const [L, seed] of [[2, 11], [3, 222], [4, 3333], [2, 44], [3, 555], [1, 66]]) {
    // one synchronous call per depth: the game's own loop never runs in between
    const r = await page.evaluate(async ([L, seed]) => {
      const ent = await import('./js/entities.js'), dg = await import('./js/dungeon.js'), tr = await import('./js/trap.js'), rc = await import('./js/recap.js');
      window.__dbg.goto(L, seed);
      const G = window.__G, map = G.map, p = G.player, out = [], dirs = [];
      const { W } = dg, hall = map.rooms[map.stairs];
      G.god = false;
      for (const e of G.enemies) e.dead = true; // only our own dummies
      G.enemies.length = 0;
      const dummy = (x, z) => { const e = window.__dbg.foe('warrior', x - p.pos.x, z - p.pos.z); e.hp = e.maxHp = 1e6; e.pos.x = x; e.pos.z = z; return e; };
      const clear = () => { for (const e of G.enemies) G.levelGroup.remove(e.model?.group); G.enemies.length = 0; for (const pr of G.projs) G.levelGroup.remove(pr.mesh); G.projs.length = 0; for (const t of G.traps || []) t.gone = true; };
      const mouths = [...map.doorTiles];
      const run = (open) => {
        for (const [gx, gz] of mouths) {
          const ox = gx < hall.x ? -1 : gx >= hall.x + hall.w ? 1 : 0, oz = gz < hall.y ? -1 : gz >= hall.y + hall.h ? 1 : 0;
          if (Math.abs(ox) + Math.abs(oz) !== 1) continue;
          dirs.push(`${ox},${oz}`);
          for (const back of [0.87, 1.3, 2]) for (const front of [0.87, 2, 5]) {
            const fx = gx - ox * back, fz = gz - oz * back, hx = gx + ox * front, hz = gz + oz * front;
            if (!dg.walkable(fx, fz) || !dg.walkable(hx, hz)) continue;
            p.pos.x = hx; p.pos.z = hz;
            const a = Math.atan2(fx - hx, fz - hz);
            const shoot = (kind, name, dt, da, extra = {}) => {
              clear(); const e = dummy(fx, fz);
              const pr = ent.spawnProj({ kind, owner: 'p', x: hx + Math.sin(a + da) * 0.5, z: hz + Math.cos(a + da) * 0.5, a: a + da, speed: kind === 'wave' ? 14 : 21, dmg: 50, type: 'phys', life: 0.9, r: kind === 'wave' ? 0.9 : 0.22, pierce: 9, ...(kind === 'burst' ? {} : { src: 'main' }), resHits: 0, ...extra });
              for (let t = 0; t < 1 && G.projs.includes(pr); t += dt) ent.updateProjs(dt);
              out.push([open, name, e.hp < e.maxHp]);
            };
            for (const dt of [1 / 60, 1 / 30, 0.05]) for (const da of [0, 0.12, -0.12]) shoot('arrow', `arrow ${Math.round(1 / dt)} fps`, dt, da);
            shoot('burst', 'arcane burst', 1 / 60, 0);
            shoot('wave', 'sword wave', 1 / 60, 0);
            if (front < 1.5) {
              // a second foe in front of the gate: its Resonance blast and chain, and the rings' carry, stay outside
              for (const [k, name] of [['detonate', 'Detonation'], ['chain', 'Chain']]) {
                clear(); const e = dummy(fx, fz), n = dummy(hx, hz);
                p.pos.x = hx + ox * 1.5; p.pos.z = hz + oz * 1.5;
                const pr = ent.spawnProj({ kind: 'arrow', owner: 'p', x: p.pos.x, z: p.pos.z, a, speed: 21, dmg: 50, type: 'phys', life: 0.9, r: 0.22, pierce: 0, src: 'main', res: { [k]: true }, resHits: 0 });
                for (let i = 0; i < 60 && G.projs.includes(pr); i++) ent.updateProjs(1 / 60);
                out.push([open, name, e.hp < e.maxHp]);
                if (!(n.hp < n.maxHp)) out.push([open, `${name}: foe outside is not hit`, !open]);
                p.pos.x = hx; p.pos.z = hz;
              }
              // the trap set at the gate, armed and thrown
              for (const state of ['chase', 'windup']) {
                clear(); const e = dummy(fx, fz); e.state = state; p.trapCd = 0; p.mana = 999;
                tr.placeTrap(); for (let i = 0; i < 60; i++) tr.updateTraps(1 / 60);
                out.push([open, `trap (${state})`, (e.snareT || 0) > 0]);
              }
              // the foe's blow and area damage
              clear(); const e = dummy(fx, fz); p.iframes = 0; p.hp = p.stats.maxHp;
              ent.damagePlayer(5, fx, fz, rc.foeSrc(e, 'Slam'));
              out.push([open, 'foe hits hero', p.hp < p.stats.maxHp]); p.iframes = 0; p.hp = p.stats.maxHp;
            }
          }
        }
      };
      run(false);
      map.doorsOpen = true; run(true);
      clear(); map.doorsOpen = false;
      return { out, dirs };
    }, [L, seed]);
    r.dirs.forEach((d) => dirs.add(d));
    for (const [open, name, hit] of r.out) { const t = tally[name] ??= { closed: [0, 0], open: [0, 0] }; const k = t[open ? 'open' : 'closed']; k[1]++; if (hit) k[0]++; }
  }
  console.log(`gate directions: ${[...dirs].join('  ')}`);
  check(dirs.size >= 3, 'gates on at least three sides of the hall tested');
  for (const [name, t] of Object.entries(tally)) {
    check(t.closed[0] === 0, `${name}: ${t.closed[0]} of ${t.closed[1]} get through the closed gate`);
    if (/arrow|burst|hero|wave|Deton|Chain$/.test(name)) check(t.open[0] > 0, `${name}: ${t.open[0]} of ${t.open[1]} land once it is open`);
  }
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
