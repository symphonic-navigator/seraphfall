#!/usr/bin/env node
// Loot omens together never drop more than Treasure Hoard alone (ADR 0118).
//   node tools/regress/loot-omens.mjs [root]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = process.argv[2] || new URL('../../', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const srv = createServer(async (q, r) => {
  try { const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); const b = await readFile(join(root, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': types[extname(p) || '.html'] || 'application/octet-stream' }); r.end(b); }
  catch { r.writeHead(404); r.end(); }
}).listen(0);
await new Promise((ok) => srv.once('listening', ok));
let bad = 0; const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${srv.address().port}/?dev=1&wisp=off`);
  await page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 90000 });
  const got = await page.evaluate(async () => {
    const m = await import('./js/modifiers.js'), G = window.__G, was = { mods: G.mods, level: G.level, map: G.map, player: G.player };
    G.level = 4; G.map = { isTown: false }; G.player = { boost: {} };
    const of = (mods, boost = {}) => { G.mods = mods; G.player.boost = boost; return m.modDrops().item; };
    const out = { none: of([]), iron: of(['ironhide']), hoard: of(['hoard']), both: of(['ironhide', 'hoard']), fountain: of(['ironhide'], { hoard: 60 }) };
    Object.assign(G, was); return out;
  });
  check(got.none === 1 && got.iron === 1.6 && got.hoard === 2.5, `each omen alone is unchanged (${JSON.stringify(got)})`);
  check(got.both === 2.5, 'Ironhide and Treasure Hoard together stay at 2.5');
  check(got.fountain === 2.5, 'so do Ironhide and a Hoard from a fountain');
} finally { await browser.close(); srv.close(); }
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
