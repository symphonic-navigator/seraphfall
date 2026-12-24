#!/usr/bin/env node
// Crash and freeze recorder (ADR 0100), in a real browser: an exception in one step does not stop the picture and
// is noted once; an endless loop is named after the next start; NaN can't hang the path search.
//   node tools/regress/blackbox.mjs [root]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(process.argv[2] || new URL('../..', import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.css': 'text/css' };
const server = createServer(async (q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/?dev=1&wisp=off`;
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const br = await chromium.launch({ args: ['--use-gl=swiftshader', '--mute-audio'] });
const ctx = await br.newContext({ viewport: { width: 480, height: 270 } });
const open = async () => {
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__G && ['title', 'play', 'pause'].includes(window.__G.mode), null, { timeout: 90000 });
  return page;
};
let page = await open();
check((await page.evaluate(() => __crashes().length)) === 0, 'a first start reports nothing');
await page.evaluate(() => { __dbg.run('bow', 'ranger'); });
await page.waitForFunction(() => __G.mode === 'play' && __G.time > 0.2, null, { timeout: 60000 });

// NaN and Infinity reach the path search (the page would hang here without the guard)
const nan = await Promise.race([
  page.evaluate(async () => { const d = await import('./js/dungeon.js'), p = __G.player.pos; return [d.findPath(p.x, p.z, NaN, p.z), d.findPath(NaN, p.z, p.x, p.z), d.findPath(p.x, p.z, Infinity, 3)].every((x) => x === null); }),
  new Promise((r) => setTimeout(() => r('hang'), 15000)),
]);
check(nan === true, `findPath gives up on NaN and Infinity (got ${nan})`);
if (nan !== true) { await br.close(); process.exit(1); }

// an exception in every frame: noted once, and the frames still get drawn
const ex = await page.evaluate(async () => {
  const real = __G.projs; let draws = 0;
  const rr = __G.renderer.render; __G.renderer.render = function (...a) { draws++; return rr.apply(this, a); };
  Object.defineProperty(__G, 'projs', { configurable: true, get() { throw new Error('test: broken shots'); } });
  const f0 = __G.time, t0 = performance.now(); while (draws < 4 && performance.now() - t0 < 20000) await new Promise((r) => setTimeout(r, 100));
  Object.defineProperty(__G, 'projs', { configurable: true, writable: true, value: real });
  __G.renderer.render = rr;
  const l = __crashes().filter((c) => c.what === 'error');
  return { draws, n: l.length, step: l[0]?.step, stack: l[0]?.stack, moved: __G.time > f0 };
});
check(ex.draws > 2, `the picture keeps going through an exception (${ex.draws} draws)`);
check(ex.n === 1 && ex.step === 'shots' && /broken shots/.test(ex.stack), `noted once, in step "shots" (got ${ex.n}, "${ex.step}")`);

// normal end: nothing to report
await page.waitForTimeout(1500);
await page.reload(); await page.waitForFunction(() => window.__G && window.__G.mode !== 'loading' && window.__crashes, null, { timeout: 90000 });
check((await page.evaluate(() => __crashes().filter((c) => c.what === 'gone' || c.what === 'hang').length)) === 0, 'a normal reload is no crash');

// an endless loop while the foes move, then the tab is killed and the game started again
await page.waitForFunction(() => window.__G.player || window.__G.mode === 'title', null, { timeout: 60000 });
await page.evaluate(() => { if (__G.mode === 'title') __dbg.run('bow', 'ranger'); else document.dispatchEvent(new Event('x')); });
await page.waitForTimeout(3000);
await page.evaluate(() => { document.querySelectorAll('.show').forEach(() => 0); __G.mode = 'play'; });
await page.waitForTimeout(2500);
page.evaluate(() => setTimeout(() => { const E = __G.enemies; Object.defineProperty(__G, 'enemies', { configurable: true, get() { if (localStorage.getItem('seraphfall.bb.step') === 'foes') for (;;); return E; } }); })).catch(() => {});
await page.waitForTimeout(3000);
const cdp = await br.newBrowserCDPSession();
const { targetInfos } = await cdp.send('Target.getTargets');
for (const t of targetInfos.filter((x) => x.type === 'page' && x.url.startsWith(url.split('?')[0]))) await cdp.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {});
await new Promise((r) => setTimeout(r, 1500));
page = await open();
const h = await page.evaluate(() => __crashes().find((c) => c.what === 'hang'));
check(h?.step === 'foes', `the next start names the step it froze in (got "${h?.step}")`);
check(h?.snap?.depth === 1 && Array.isArray(h?.snap?.near), `with the last snapshot (depth ${h?.snap?.depth}, ${h?.snap?.near?.length} foes near, ${JSON.stringify(h?.snap?.gpu)})`);
const cost = await page.evaluate(async () => { const b = await import('./js/blackbox.js'); const t = performance.now(); for (let i = 0; i < 1500; i++) b.mark('foes'); return (performance.now() - t) / 100; });
check(cost < 1, `15 step marks cost ${cost.toFixed(3)} ms per frame`);
await br.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok'); process.exit(fail ? 1 : 0);
