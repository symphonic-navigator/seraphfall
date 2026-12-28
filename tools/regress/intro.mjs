#!/usr/bin/env node
// The loading intro (ADR 0145): it waits for the press that sound needs, plays to the title, can be skipped by key and
// controller without the press reaching the title menu, stays away from reloads in a run, and no missing file stops the start.
//   node tools/regress/intro.mjs [film skip pad early muted missing reload]   (serves the repo itself; needs playwright; about a minute and a half)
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

const only = process.argv.slice(2), part = (name, fn) => (!only.length || only.includes(name) ? queue(fn) : null);
// three browsers at a time: more, and the software renderer is too slow for the times checked here
let busy = 0; const line = [];
const queue = async (fn) => { if (busy >= 3) await new Promise((r) => line.push(r)); busy++; try { await fn(); } finally { busy--; line.shift()?.(); } };
await Promise.all([
  part('film', async () => { // the whole film
    const p = await open('&intro=on');
    ok(await phase(p, 'gate'), 'waits for a press before the sound'); ok(/Press any key/.test(await p.textContent('#intro p')), 'says so');
    await p.keyboard.press('Enter'); ok(await phase(p, 'film', 20000), 'a key starts it'); ok(await p.evaluate(() => window.__intro.sound), 'with sound');
    const song = await p.waitForFunction(() => document.getElementById('title').classList.contains('show') && [window.__dbg.songAt('title')], null, { timeout: 60000 }).then((h) => h.jsonValue(), () => [0]);
    ok(await title(p), 'the title stands at the end'); ok((await mode(p)) === 'title', 'nothing chosen yet', await mode(p));
    ok(song[0] === null, 'the title song waits for the last blow', song[0]);
    ok(await p.waitForFunction(() => window.__dbg.songAt('title') > 0.2, null, { timeout: 15000 }).then(() => true, () => false), 'then it plays from the top', await p.evaluate(() => window.__dbg.songAt('title')));
    ok(await p.waitForFunction(() => !document.getElementById('intro'), null, { timeout: 15000 }).then(() => true, () => false), 'the film is gone from the page');
    ok(!p.errs.length, 'no errors', p.errs.join('; '));
  }),
  part('skip', async () => { // skipped by key
    const p = await open('&intro=on'); await phase(p, 'gate'); await p.keyboard.press('Enter'); await phase(p, 'film', 20000); await p.waitForTimeout(700);
    await p.keyboard.press('Enter'); ok(await phase(p, 'over', 20000), 'a key skips it'); ok(await title(p), 'the title comes'); await p.waitForTimeout(400);
    ok((await mode(p)) === 'title', 'the key that skipped chooses nothing', await mode(p));
  }),
  part('pad', async () => { // a controller. The page plays the hand itself: every call from here counts as a click and would free the sound
    const p = await open('&intro=on', (pg) => pg.addInitScript(() => {
      const b = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), log = window.__log = []; let step = 0, up = 0;
      navigator.getGamepads = () => [{ connected: true, index: 0, id: 'test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: b }];
      const at = () => { const it = window.__intro, s = it?.phase(); return s === 'gate' ? (/One key or click/.test(document.querySelector('#intro p').textContent) ? 'told' : 'gate') : s; };
      const plan = ['gate', 'told', 'film', 'over'];
      setInterval(() => { // press at every stop, hold until it has worked, let go for a while
        const now = at(); if (now !== plan[step]) return;
        if (b[0].pressed) { b[0].pressed = false; up = performance.now() + 800; } else if (performance.now() > up) { log.push(now); step++; if (now !== 'over') b[0].pressed = true; }
      }, 25);
    }));
    await p.waitForTimeout(22000);
    const log = (await p.evaluate(() => window.__log)).join(' ');
    ok(log === 'gate told film over', 'a controller is told about the sound, goes on without, and skips', log); ok(await title(p), 'the title comes'); await p.waitForTimeout(500);
    ok((await mode(p)) === 'title', 'the button that skipped chooses nothing', await mode(p));
  }),
  part('early', async () => { // skipped while the game still loads
    let go; const gate = new Promise((r) => { go = r; });
    const p = await open('&intro=on&load=need', (pg) => pg.route('**/assets/models/**', async (r) => { await gate; await r.continue().catch(() => {}); }));
    await phase(p, 'gate'); await p.keyboard.press('Enter'); await phase(p, 'film', 20000); await p.waitForTimeout(700); await p.keyboard.press('Enter'); await phase(p, 'over', 20000); await p.waitForTimeout(600);
    const st = await p.evaluate(() => [!!document.getElementById('intro'), document.getElementById('loading')?.textContent, window.__load.ready, window.__intro.phase()].join('/'));
    ok(/^false\/Now Loading.*\/false\/over$/.test(st), 'skipped too early: the loading bar stands there', st);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/bar.png' });
    go(); ok(await title(p), 'and then the title');
  }),
  part('muted', async () => { // sound switched off: nothing to wait for
    const p = await open('&intro=on', (pg) => pg.addInitScript(() => localStorage.setItem('seraphfall.muted', '1')));
    ok(await phase(p, 'film'), 'muted: it starts by itself');
  }),
  part('missing', async () => { // its files are missing
    const p = await open('&intro=on', (pg) => pg.route('**/intro.webp', (r) => r.abort()));
    ok(await title(p), 'without its picture the title comes all the same'); ok(!p.errs.length, 'no errors', p.errs.join('; '));
  }),
  part('reload', async () => { // a reload in a run
    const p = await open('', (pg) => pg.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); sessionStorage.setItem('seraphfall.live', '1'); }));
    ok(!(await p.evaluate(() => window.__intro)), 'a reload in a run has no intro');
  }),
]);
await browser.close(); server.close();
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
