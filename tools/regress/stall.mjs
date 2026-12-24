#!/usr/bin/env node
// Stalls that end by themselves (ADR 0100): the recorder names what stood still, and leaves a hidden tab alone.
//   node tools/regress/stall.mjs [root]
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
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const br = await chromium.launch({ args: ['--use-gl=swiftshader', '--mute-audio'] });
const page = await (await br.newContext({ viewport: { width: 320, height: 180 } })).newPage();
// frames can be held back, like a graphics process or a desktop that asks for none
await page.addInitScript(() => {
  const raf = window.requestAnimationFrame.bind(window); let held = null; window.__hold = false;
  window.requestAnimationFrame = (f) => (window.__hold ? (held = f, 0) : raf((t) => (window.__hold ? (held = f) : f(t))));
  window.__release = () => { window.__hold = false; const f = held; held = null; if (f) raf(f); };
});
await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
await page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 90000 });
await page.evaluate(() => __dbg.run('bow', 'ranger'));
await page.waitForFunction(() => __G.mode === 'play' && __G.time > 1, null, { timeout: 60000 });
const settle = async () => { await page.waitForTimeout(7000); return page.evaluate(() => { const l = __crashes().filter((c) => c.what === 'stall'); return { n: l.length, last: l[0] }; }); };
const base = (await settle()).n;

await page.evaluate(() => { window.__hold = true; }); await page.waitForTimeout(3500);
const noted = await page.evaluate(() => +localStorage.getItem('seraphfall.bb.still'));
await page.evaluate(() => __release());
let s = await settle();
check(s.n === base + 1 && s.last.stood === 'picture' && s.last.ms > 3000, `no frames, page alive: "${s.last?.stood}", ${s.last?.ms} ms (timer gap ${s.last?.timerMs} ms)`);
check(noted >= 2, `and it is noted while it lasts, in case the tab never comes back (${noted} s)`);

await page.evaluate(() => { setTimeout(() => { const t = performance.now(); while (performance.now() - t < 2500); }, 0); });
s = await settle();
check(s.n === base + 2 && s.last.stood === 'main thread', `something else blocks the page: "${s.last?.stood}", ${s.last?.ms} ms, ${JSON.stringify(s.last?.tasks?.map((t) => [t.type, t.ms]))}`);

await page.evaluate(() => { const real = __G.projs; let once = true; Object.defineProperty(__G, 'projs', { configurable: true, set() {}, get() { if (once && localStorage.getItem('seraphfall.bb.step') === 'shots') { once = false; const t = performance.now(); while (performance.now() - t < 2500); } return real; } }); });
s = await settle();
check(s.n === base + 3 && s.last.stood === 'step' && s.last.step === 'shots', `our own step is slow: "${s.last?.stood}" in "${s.last?.step}", ${s.last?.slowMs} ms`);

await page.evaluate(() => { let h = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); window.__hold = true; window.__show = () => { h = false; document.dispatchEvent(new Event('visibilitychange')); __release(); }; });
await page.waitForTimeout(3500); await page.evaluate(() => __show());
s = await settle();
check(s.n === base + 3, 'a tab out of view is no stall');
await br.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok'); process.exit(fail ? 1 : 0);
