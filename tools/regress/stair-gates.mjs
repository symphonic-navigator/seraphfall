#!/usr/bin/env node
// Regression: one gate per entrance of the stairs hall (2026-12-21 playtest: a forest depth showed eight gates in
// a row because the corridor to the stairs hall ran along its wall instead of into it).
// Builds every depth from many seeds and checks that the sealed gate tiles form one straight mouth per corridor,
// at most LAYOUT.corridorW tiles wide, and that the gate still seals the stairs hall (generate() checks that too).
//   node tools/regress/stair-gates.mjs        (serves the repo itself; needs playwright, see tools/lab)
//   SEEDS=200 node tools/regress/stair-gates.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SEEDS = +(process.env.SEEDS || 120);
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
const page = await browser.newPage();
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?nosave');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  const stats = await page.evaluate(async (SEEDS) => {
    const dg = await import('./js/dungeon.js'), sv = await import('./js/save.js');
    const { W, LAYOUT } = dg;
    const out = [];
    for (let L = 1; L <= 8; L++) {
      let fails = 0, maps = 0, bad = 0, maxMouth = 0, gates = 0, worst = null;
      for (let s = 0; s < SEEDS; s++) {
        sv.seedRandom(5000 + s * 7919 + L);
        let m;
        try { m = dg.generate(L); } catch { fails++; continue; } finally { sv.unseedRandom(); }
        maps++; gates += m.doorTiles.length;
        // 4-connected clusters of gate tiles = mouths
        const left = new Set(m.doorTiles.map(([x, y]) => y * W + x));
        let mapBad = false;
        while (left.size) {
          const [first] = left; left.delete(first);
          const q = [first], cl = [first];
          while (q.length) {
            const c = q.pop();
            for (const n of [c + 1, c - 1, c + W, c - W]) if (left.has(n)) { left.delete(n); q.push(n); cl.push(n); }
          }
          const xs = cl.map((i) => i % W), ys = cl.map((i) => (i / W) | 0);
          const straight = new Set(xs).size === 1 || new Set(ys).size === 1;
          maxMouth = Math.max(maxMouth, cl.length);
          if (!straight || cl.length > LAYOUT.corridorW) mapBad = true;
        }
        if (mapBad) { bad++; worst ??= { seed: 5000 + s * 7919 + L, tiles: m.doorTiles.length }; }
      }
      out.push({ L, maps, fails, bad, maxMouth, gates: +(gates / Math.max(1, maps)).toFixed(1), worst: worst ? JSON.stringify(worst) : '' });
    }
    return out;
  }, SEEDS);
  console.table(stats);
  for (const s of stats) {
    check(s.fails === 0, `depth ${s.L}: ${SEEDS} seeds generate`);
    check(s.bad === 0, `depth ${s.L}: every gate mouth is straight and at most 3 tiles wide (bad maps: ${s.bad}, widest ${s.maxMouth})`);
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
