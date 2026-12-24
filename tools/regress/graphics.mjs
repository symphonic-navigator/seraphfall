#!/usr/bin/env node
// Graphics memory and a lost graphics context (ADR 0112), in a real browser: a loss stops the game at once and ends in
// the pause menu; losing it again and again reloads into the autosave, once; foes and depths give their memory back.
//   node tools/regress/graphics.mjs [root] [loss|memory]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(process.argv[2] || new URL('../..', import.meta.url).pathname), only = process.argv[3];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.css': 'text/css' };
const server = createServer(async (q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const br = await chromium.launch({ args: ['--use-gl=swiftshader', '--mute-audio'] });
let page;
const start = async () => { // a fresh context each time: the same tab would resume its run instead of the title (save.js)
  await page?.context().close();
  page = await (await br.newContext({ viewport: { width: 320, height: 180 } })).newPage();
  page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
  await page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 90000 });
  await page.evaluate(async () => { __dbg.run('bow', 'ranger'); await new Promise((r) => setTimeout(r, 1500)); __dbg.goto(5); });
  await page.waitForFunction(() => __G.mode === 'play' && __G.level === 5, null, { timeout: 60000 });
  await page.waitForTimeout(3000);
};
const lose = () => page.evaluate(() => { const g = __G.renderer.getContext(); window.__lose ||= g.getExtension('WEBGL_lose_context'); __lose.loseContext(); });
const restore = () => page.evaluate(() => __lose.restoreContext());
const st = () => page.evaluate(() => ({ t: __G.time, hp: __G.player?.hp, mode: __G.mode, panel: !!document.querySelector('#gfxLost.show'), what: __crashes().map((c) => c.what + (c.outcome ? `:${c.outcome}` : '')) }));

if (only !== 'memory') {
  await start();
  await lose(); await page.waitForTimeout(600);
  const a = await st(); await page.waitForTimeout(3000); const b = await st();
  check(a.panel && b.t === a.t && b.hp === a.hp, `the game stands still while the picture is gone (time ${a.t} -> ${b.t}, life ${a.hp} -> ${b.hp})`);
  const glErr = []; page.on('console', (m) => { if (/INVALID_OPERATION|not a query/.test(m.text())) glErr.push(m.text()); });
  await restore();
  await page.waitForFunction(() => !document.querySelector('#gfxLost.show'), null, { timeout: 40000 });
  const c = await st();
  check(c.mode === 'pause' && !c.panel, `back in the pause menu (mode ${c.mode})`);
  check(c.what.filter((w) => w === 'graphics').length === 1 && c.what.includes('graphics-end:recovered'), `one report for the loss and one for its end (${c.what})`);
  check(c.what.every((w) => w !== 'error'), 'no exception on the way');
  await page.evaluate(() => { __G.mode = 'play'; document.querySelector('#pause').classList.remove('show'); });
  await page.waitForTimeout(3000);
  check((await st()).t > c.t, 'and it plays on');
  check(!glErr.length, `no stale graphics queries (${glErr[0] || 'none'})`);
  // lost again and again: one reload into the autosave
  await page.waitForTimeout(12500);
  let nav = 0; page.on('framenavigated', () => nav++);
  await lose(); await page.waitForTimeout(400); await restore(); await page.waitForTimeout(400); await lose(); await page.waitForTimeout(400); await restore(); await page.waitForTimeout(400);
  await lose();
  await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode) && !document.querySelector('#gfxLost'), null, { timeout: 90000 });
  const d = await page.evaluate(() => ({ depth: __G.level, hp: __G.player.hp, mode: __G.mode }));
  check(nav === 1 && d.depth === 5 && d.hp > 0, `three losses in a row reload into the saved run (${nav} reload, depth ${d.depth}, life ${d.hp}, ${d.mode})`);
  await page.waitForTimeout(2000);
  await lose(); await page.waitForTimeout(10500);
  const e = await page.evaluate(() => ({ panel: !!document.querySelector('#gfxLost.show'), button: document.querySelector('#gfxLost .opt')?.style.display === '' }));
  check(nav === 1 && e.panel && e.button, `after that it asks instead of reloading in circles (${nav} reload, button ${e.button})`);
}
if (only !== 'loss') {
  await start();
  const mem = () => page.evaluate(() => ({ ...__G.renderer.info.memory }));
  const walk = async (n) => { for (let i = 0; i < n; i++) { await page.evaluate(() => { const E = __G.enemies.filter((e) => !e.dead && !e.isBoss), e = E[(Math.random() * E.length) | 0]; __G.mode = 'play'; __dbg.tp(e.pos.x + 1, e.pos.z); __G.player.hp = __G.player.stats.maxHp; for (const x of E) if (Math.hypot(x.pos.x - __G.player.pos.x, x.pos.z - __G.player.pos.z) < 5) x.hp = 1; }); await page.waitForTimeout(1200); } };
  const m0 = await mem(); await walk(14); const m1 = await mem();
  await page.evaluate(() => { __G.mode = 'play'; __dbg.goto(5); }); await page.waitForTimeout(3000); const m2 = await mem();
  await walk(14); await page.evaluate(() => { __G.mode = 'play'; __dbg.goto(5); }); await page.waitForTimeout(3000); const m3 = await mem();
  console.log('     fresh', m0, 'explored', m1, 'next depth', m2, 'and again', m3);
  check(m2.textures < 140 && m3.textures < 140 && m2.geometries < 180 && m3.geometries < 180, 'a new depth starts with the memory of the last one given back');
}
await br.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok'); process.exit(fail ? 1 : 0);
