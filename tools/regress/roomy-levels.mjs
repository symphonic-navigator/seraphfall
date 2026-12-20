#!/usr/bin/env node
// Regression: roomier halls and wider corridors (ADR 0047).
// Part 1 builds every depth from many seeds and measures it: generation never fails, halls average ~25 % more
// floor than the old 7-13 x 7-12 halls (mean 95 tiles), corridors are 3 tiles wide, side chambers get built.
// Part 2 plays each depth in the real game: stairs / portal, guardians, keybearer, frame time, and a same-seed
// rebuild gives the same level signature (save.js).
//   node tools/regress/roomy-levels.mjs            (serves the repo itself; needs playwright, see tools/lab)
//   ROOT=/path/to/other/checkout node ...          (measure another build, e.g. master, part 1 only with STATS=1)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const statsOnly = !!process.env.STATS;
const SEEDS = +(process.env.SEEDS || 40);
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

  // ---- part 1: generation statistics
  const stats = await page.evaluate(async (SEEDS) => {
    const dg = await import('./js/dungeon.js'), sv = await import('./js/save.js');
    const { W, H, T } = dg;
    const out = [];
    for (let L = 1; L <= 8; L++) {
      let ms = 0, area = 0, halls = 0, side = 0, sideArea = 0, corr = 0, narrow = 0, doors = 0, fails = 0;
      for (let s = 0; s < SEEDS; s++) {
        sv.seedRandom(1000 + s * 7919 + L);
        const t0 = performance.now();
        let m;
        try { m = dg.generate(L); } catch { fails++; continue; } finally { sv.unseedRandom(); }
        ms += performance.now() - t0;
        doors += m.doorTiles.length;
        for (const r of m.rooms) {
          let n = 0;
          for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (m.roomId[y * W + x] === r.id && m.grid[y * W + x] !== T.WALL) n++;
          if (r.side) { side++; sideArea += n; } else if (!r.branch && !r.boss) { halls++; area += n; }
        }
        // corridor width: floor tiles outside every room; the shorter of the horizontal and vertical floor run
        const fl = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m.grid[y * W + x] !== T.WALL && m.grid[y * W + x] !== T.VOID;
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          if (m.roomId[y * W + x] !== -1 || !fl(x, y)) continue;
          let a = 1, b = 1;
          for (let k = 1; k < 6 && fl(x + k, y); k++) a++; for (let k = 1; k < 6 && fl(x - k, y); k++) a++;
          for (let k = 1; k < 6 && fl(x, y + k); k++) b++; for (let k = 1; k < 6 && fl(x, y - k); k++) b++;
          corr++; if (Math.min(a, b) < 3) narrow++;
        }
      }
      const ok = SEEDS - fails;
      out.push({ L, fails, ms: +(ms / ok).toFixed(1), hall: +(area / halls).toFixed(1), halls: +(halls / ok).toFixed(1), side: +(side / ok).toFixed(1), sideArea: +(sideArea / Math.max(1, side)).toFixed(1), narrow: +(100 * narrow / Math.max(1, corr)).toFixed(1), doors: +(doors / ok).toFixed(1) });
    }
    return out;
  }, SEEDS);
  console.table(stats);
  if (!statsOnly) {
    for (const s of stats) {
      check(s.fails === 0, `depth ${s.L}: ${SEEDS} seeds generate (${s.ms} ms each)`);
      // master (2026-12-20, 40 seeds): forest/roots 81-82, cellar/hell 93-94, heaven 82, sanctum depth 78 tiles
      const old = { 1: 81.7, 2: 81.1, 7: 81.9, 8: 77.9 }[s.L] ?? 93.7;
      check(s.hall / old > 1.2, `depth ${s.L}: halls average ${s.hall} tiles of floor, +${Math.round(100 * (s.hall / old - 1))} % (was ${old})`);
      // the forest's rounded halls leave a few short corridor stubs along their rims
      check(s.narrow < 8, `depth ${s.L}: ${s.narrow} % of corridor tiles narrower than 3 (master: 35-84 %)`);
    }

    // ---- part 2: play every depth
    await page.evaluate(() => window.__dbg.start('bow'));
    await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
    for (let L = 1; L <= 8; L++) {
      const r = await page.evaluate(async (L) => {
        const G = window.__G;
        window.__dbg.goto(L);
        await new Promise((res) => setTimeout(res, 400));
        const m = G.map;
        const stairsRoom = m.rooms[m.stairs];
        const out = {
          down: !!m.stairsDown, up: !!m.stairsUp, isBoss: m.isBoss, biome: G.biome.id,
          foes: G.enemies.filter((e) => !e.dead).length,
          guardians: G.enemies.filter((e) => e.guardian).length,
          keybearer: G.enemies.some((e) => e.keybearer),
          boss: !!G.boss,
          playerFloor: m.grid[Math.floor(G.player.pos.z + 0.5) * m.W + Math.floor(G.player.pos.x + 0.5)] === 1,
          stairsInRoom: !m.stairsDown || m.roomId[m.stairsDown.az * m.W + m.stairsDown.ax] === stairsRoom.id,
        };
        // frame time over ~2 s of real frames
        const t0 = performance.now(); let n = 0;
        await new Promise((res) => { const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
        out.frameMs = +((performance.now() - t0) / n).toFixed(1);
        const li = (await import('./js/lighting.js')).lightingInfo(), info = G.renderer.info.render;
        out.calls = info.calls; out.tris = info.triangles; out.lights = li.sources; out.objects = G.levelGroup.children.length;
        return out;
      }, L);
      const wantDown = L < 6, wantPortal = !r.isBoss && !wantDown;
      check(r.playerFloor, `depth ${L} (${r.biome}): hero starts on floor`);
      if (wantDown) check(r.down && r.stairsInRoom, `depth ${L}: stairs down in the exit hall`);
      if (L > 1) check(r.up, `depth ${L}: stairs up`);
      if (r.isBoss) check(r.boss, `depth ${L}: the Archon is there`);
      else check(r.keybearer && r.foes > 30, `depth ${L}: keybearer + ${r.foes} foes, ${r.guardians} guardians`);
      console.log(`     depth ${L}: frame ${r.frameMs} ms (swiftshader), ${r.calls} draw calls, ${r.tris} triangles, ${r.lights} light sources, ${r.objects} level objects${wantPortal ? ', portal exit' : ''}`);
    }
    // determinism: building the same seed twice gives the same level signature
    const same = await page.evaluate(async () => {
      const dg = await import('./js/dungeon.js'), sv = await import('./js/save.js');
      const a = [], b = [];
      for (const arr of [a, b]) for (let L = 1; L <= 8; L++) { sv.seedRandom(4242 + L); const m = dg.generate(L); sv.unseedRandom(); arr.push(Array.from(m.grid).join('').length + ':' + m.rooms.map((r) => `${r.x},${r.y},${r.w},${r.h}`).join('|')); }
      return a.every((v, i) => v === b[i]);
    });
    check(same, 'same seed builds the same depth (autosave resume)');
  }
} finally {
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  await browser.close(); server.close();
}
process.exit(fail ? 1 : 0);
