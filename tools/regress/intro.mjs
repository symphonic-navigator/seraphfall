#!/usr/bin/env node
// The loading intro (ADR 0145): it waits for the press that sound needs, plays to the title, can be skipped by key and
// controller without the press reaching the title menu, stays away from reloads in a run, and no missing file stops the start.
//   node tools/regress/intro.mjs   (serves the repo itself; needs playwright; about a minute)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/?wisp=off&opening=off`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let bad = 0;
const ok = (c, what, more = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${more !== '' ? ` (${more})` : ''}`); };
async function open(query, prep) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }), page = await ctx.newPage();
  page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message));
  if (prep) await prep(page, ctx);
  await page.goto(url + query); return page;
}
const phase = (p, want, ms = 40000) => p.waitForFunction((w) => window.__intro?.phase() === w, want, { timeout: ms, polling: 50 }).then(() => true, () => false);
const title = (p, ms = 60000) => p.waitForFunction(() => document.getElementById('title').classList.contains('show') && !document.getElementById('loading'), null, { timeout: ms }).then(() => true, () => false);
const mode = (p) => p.evaluate(() => window.__G.mode);

await Promise.all([
  (async () => { // the whole film
    const p = await open('&intro=on');
    ok(await phase(p, 'gate'), 'waits for a press before the sound'); ok(/Press any key/.test(await p.textContent('#intro p')), 'says so');
    await p.keyboard.press('Enter'); ok(await phase(p, 'film', 20000), 'a key starts it'); ok(await p.evaluate(() => window.__intro.sound), 'with sound');
    ok(await title(p), 'the title stands at the end'); ok((await mode(p)) === 'title', 'nothing chosen yet', await mode(p));
    const quiet = await p.evaluate(() => window.__dbg.songAt?.('title') ?? null);
    ok(quiet === null, 'the title song waits for the last blow', quiet);
    ok(await p.waitForFunction(() => window.__dbg.songAt('title') > 0.2, null, { timeout: 15000 }).then(() => true, () => false), 'then it plays from the top', await p.evaluate(() => window.__dbg.songAt('title')));
    ok(await p.waitForFunction(() => !document.getElementById('intro'), null, { timeout: 15000 }).then(() => true, () => false), 'the film is gone from the page');
    ok(!p.errs.length, 'no errors', p.errs.join('; '));
  })(),
  (async () => { // skipped by key
    const p = await open('&intro=on'); await phase(p, 'gate'); await p.keyboard.press('Enter'); await phase(p, 'film', 20000); await p.waitForTimeout(700);
    await p.keyboard.press('Enter'); ok(await phase(p, 'over', 20000), 'a key skips it'); ok(await title(p), 'the title comes'); await p.waitForTimeout(400);
    ok((await mode(p)) === 'title', 'the key that skipped chooses nothing', await mode(p));
  })(),
  (async () => { // a controller
    const p = await open('&intro=on', (pg) => pg.addInitScript(() => { window.__b = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })); navigator.getGamepads = () => [{ connected: true, index: 0, id: 'test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: window.__b }]; }));
    // held until it has worked (the software renderer polls slowly while the game loads), then let go
    const a = async (until) => { const set = (v) => p.evaluate((x) => { __b[0].pressed = !!x; __b[0].value = x; }, v); await set(1); const r = await p.waitForFunction(until, null, { timeout: 20000, polling: 30 }).then(() => true, () => false); await p.waitForTimeout(150); await set(0); await p.waitForTimeout(600); return r; };
    await phase(p, 'gate');
    ok(await a(() => /One key or click/.test(document.querySelector('#intro p').textContent)), 'a controller alone is told about the sound');
    ok(await a(() => window.__intro.phase() === 'film'), 'a second press goes on without');
    ok(await a(() => window.__intro.phase() === 'over'), 'a button skips it'); ok(await title(p), 'the title comes'); await p.waitForTimeout(500);
    ok((await mode(p)) === 'title', 'the button that skipped chooses nothing', await mode(p));
  })(),
  (async () => { // sound switched off: nothing to wait for
    const p = await open('&intro=on', (pg) => pg.addInitScript(() => localStorage.setItem('seraphfall.muted', '1')));
    ok(await phase(p, 'film'), 'muted: it starts by itself');
  })(),
  (async () => { // its files are missing
    const p = await open('&intro=on', (pg) => pg.route('**/intro.webp', (r) => r.abort()));
    ok(await title(p), 'without its picture the title comes all the same'); ok(!p.errs.length, 'no errors', p.errs.join('; '));
  })(),
  (async () => { // a reload in a run
    const p = await open('', (pg) => pg.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); sessionStorage.setItem('seraphfall.live', '1'); }));
    ok(!(await p.evaluate(() => window.__intro)), 'a reload in a run has no intro');
  })(),
]);
await browser.close(); server.close();
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
