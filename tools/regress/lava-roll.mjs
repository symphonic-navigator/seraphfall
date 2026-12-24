#!/usr/bin/env node
// Regression: a dodge roll crosses lava when it ends on floor, and never otherwise (ADR 0110, 2026-12-24 playtest:
// a death because lava blocked the only way out). Rolls the hero (Hunter and Blade distance) from many spots on the
// banks of hell's lava in 16 directions at 60, 30 and 12 fps, and checks where each roll ends and what it passes.
// Then rolls at walls and at the closed gate, which must still stop it, and saves in the middle of a crossing.
//   node tools/regress/lava-roll.mjs        (serves the repo itself; needs playwright, see tools/lab)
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
  await page.goto(url + '?wisp=off&pet=off&mods=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  const sum = {};
  for (const [L, seed] of [[5, 11], [6, 222], [5, 3333]]) {
    // one synchronous call per depth: the game's own loop never runs in between
    const r = await page.evaluate(async ([L, seed]) => {
      const ent = await import('./js/entities.js'), dg = await import('./js/dungeon.js'), { In } = await import('./js/input.js');
      const { PLAYER } = await import('./js/data.js'), sv = await import('./js/save.js');
      window.__dbg.goto(L, seed);
      const G = window.__G, map = G.map, p = G.player, { W, H, T } = dg, rad = Math.min(p.r * 0.8, 0.42);
      G.enemies.length = 0; G.projs.length = 0;
      const n = { crossed: 0, blocked: 0, inLava: 0, inWall: 0, short: 0, missed: 0, gateRolls: 0, gateThrough: 0, saves: 0, saveBad: 0 };
      const path0 = p.path;
      const lava = (x, z) => dg.tileAt(x, z) === T.LAVA;
      const solid = (x, z) => !dg.walkable(x, z) && !lava(x, z);
      const roll = (x, z, a, dt, each) => {
        p.pos.x = x; p.pos.z = z; p.face = a; p.dodgeT = 0; p.dodgeCd = 0; p.chargeT = 0; p.kbx = p.kbz = 0; p.rootT = 0; p.hp = p.stats.maxHp;
        In.move.x = In.move.y = 0; In.pressed.dodge = true;
        let over = false, wall = false;
        for (let i = 0; i < 200; i++) {
          ent.updatePlayer(dt); In.pressed.dodge = false;
          if (lava(p.pos.x, p.pos.z)) over = true;
          if (solid(p.pos.x, p.pos.z)) wall = true;
          each?.();
          if (p.dodgeT <= 0) break;
        }
        return { over, wall, x: p.pos.x, z: p.pos.z };
      };
      const banks = [];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        if (dg.freeAt(x, y, rad) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => lava(x + a, y + b))) banks.push([x, y]);
      }
      for (const kind of ['bow', 'sword']) {
        p.path = kind;
        const D = PLAYER.dodgeSpeed * PLAYER.dodgeTime * 0.9 * (kind === 'bow' ? PLAYER.hunter.dodge : 1);
        banks.forEach(([x, z], bi) => {
          for (let k = 0; k < 16; k++) {
            const a = k * Math.PI / 8, dt = [1 / 60, 1 / 30, 1 / 12][(bi + k) % 3], sx = Math.sin(a), sz = Math.cos(a);
            // what must happen when only lava and floor lie on the straight way
            let clean = true, wet = false;
            for (let d = 0; d <= D; d += 0.1) {
              for (const [ox, oz] of [[-rad, -rad], [rad, -rad], [-rad, rad], [rad, rad]]) if (solid(x + sx * d + ox, z + sz * d + oz)) clean = false;
              if (lava(x + sx * d, z + sz * d)) wet = true;
            }
            const ex = x + sx * D, ez = z + sz * D;
            const e = roll(x, z, a, dt);
            if (!dg.freeAt(e.x, e.z, rad)) n.inLava++;
            if (e.wall) n.inWall++;
            if (e.over) n.crossed++;
            if (clean && wet && dg.freeAt(ex, ez, rad)) { if (Math.hypot(e.x - ex, e.z - ez) > 0.1) n.missed++; } // lands exactly where it would without lava
            if (clean && wet && !dg.walkable(ex, ez)) { n.blocked++; if (e.over) n.short++; } // would end in lava: stays on its bank
            if (e.over && n.saves < 40 && k % 3 === 0) {
              roll(x, z, a, 1 / 60, () => { if (p.dodgeT > 0 && lava(p.pos.x, p.pos.z)) { if (sv.saveNow()) { const s = sv.loadSave().player; n.saves++; if (!dg.freeAt(s.x, s.z, rad - 0.02)) n.saveBad++; } } });
            }
          }
        });
        // the closed gate: roll at it from outside and from inside
        for (const [gx, gz] of map.doorTiles) for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = gx + ox * 1.4, z = gz + oz * 1.4;
          if (!dg.freeAt(x, z, rad)) continue;
          n.gateRolls++;
          const e = roll(x, z, Math.atan2(-ox, -oz), 1 / 30);
          if ((e.x - gx) * ox + (e.z - gz) * oz < 0.3) n.gateThrough++;
        }
      }
      p.path = path0;
      return n;
    }, [L, seed]);
    for (const k in r) sum[k] = (sum[k] || 0) + r[k];
  }
  console.log(JSON.stringify(sum));
  check(sum.crossed > 50, `${sum.crossed} rolls cross lava`);
  check(sum.missed === 0, `rolls with floor at their end land there (${sum.missed} missed)`);
  check(sum.blocked > 50 && sum.short === 0, `${sum.blocked} rolls that would end in lava stay on their bank (${sum.short} did not)`);
  check(sum.inLava === 0, `no roll ends in lava or a wall (${sum.inLava} did)`);
  check(sum.inWall === 0, `no roll passes a wall (${sum.inWall} did)`);
  check(sum.gateRolls > 10 && sum.gateThrough === 0, `closed gate stops all ${sum.gateRolls} rolls (${sum.gateThrough} got through)`);
  check(sum.saves > 0 && sum.saveBad === 0, `${sum.saves} saves in the middle of a crossing wake on floor (${sum.saveBad} did not)`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
