#!/usr/bin/env node
// The story film before Normal (ADR 0154): it plays when a new hero starts, two presses skip it (key, mouse, controller) without
// the press reaching the game, Escape skips at once, and no missing or stuck file stops the start.
//   node tools/regress/story.mjs [film skip mouse pad missing stuck load off]   (serves the repo itself; needs playwright; about three minutes)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let bad = 0;
const ok = (c, what, more = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}${more !== '' ? ` (${more})` : ''}`); };
// a page on the hero screen, then the start of a Ranger by mouse
async function open(query, prep) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }), p = await ctx.newPage();
  p.setDefaultTimeout(90000); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  if (prep) await prep(p);
  await p.goto(`http://localhost:${server.address().port}/?intro=off&wisp=off&mods=off&opening=off${query}`);
  await p.waitForFunction(() => window.__G?.mode === 'title');
  await p.evaluate(async () => { document.querySelectorAll('#title .opt').forEach((o) => { if (/New hero/.test(o.textContent)) o.click(); }); });
  await p.waitForFunction(() => window.__G.mode === 'class');
  const card = p.locator('.hero[data-hero=ranger]'); await card.click(); await p.waitForTimeout(150);
  if ((await mode(p)) === 'class') await card.click();
  return p;
}
const mode = (p) => p.evaluate(() => window.__G.mode);
const runs = (p, ms = 60000) => p.waitForFunction(() => window.__G.mode === 'play', null, { timeout: ms }).then(() => true, () => false);
const plays = (p) => p.waitForFunction(() => document.querySelector('#story video')?.currentTime > 0.6, null, { timeout: 60000 }).then(() => true, () => false);
const gone = (p) => p.waitForFunction(() => !document.getElementById('story'), null, { timeout: 15000 }).then(() => true, () => false);
const shut = (p) => p.context().close();
const hint = (p) => p.evaluate(() => document.querySelector('#story p')?.textContent);

const only = process.argv.slice(2), part = (name, fn) => (!only.length || only.includes(name) ? queue(fn) : null);
// three browsers at a time: more, and the software renderer is too slow
let busy = 0; const line = [];
const queue = async (fn) => { if (busy >= 3) await new Promise((r) => line.push(r)); busy++; try { await fn(); } catch (e) { ok(false, 'the part ran through', e.message); } finally { busy--; line.shift()?.(); } };
await Promise.all([
  part('film', async () => {
    const p = await open('&story=on'); ok(await plays(p), 'a new hero on Normal sees the film');
    const s = await p.evaluate(async () => { const v = document.querySelector('#story video'), a = await import('./js/audio.js'); return { muted: v.muted, vol: v.volume, track: a.currentTrack(), w: v.videoWidth, len: v.duration, mode: window.__G.mode }; });
    ok(!s.muted && s.vol > 0.3, 'with sound', s.vol); ok(s.track === null, 'the title song makes room'); ok(s.w === 1280 && s.len > 52, 'whole film', s.len); ok(s.mode === 'loading', 'the run waits');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/story.png` });
    await p.evaluate(() => { const v = document.querySelector('#story video'); v.playbackRate = 8; });
    ok(await runs(p), 'the run begins after the end'); ok(await gone(p), 'the film is gone');
    ok(await p.evaluate(async () => !!(await import('./js/audio.js')).currentTrack()), 'the music of the depth plays'); ok(!p.errs.length, 'no errors', p.errs.join('; '));
    await shut(p);
  }),
  part('skip', async () => {
    const p = await open('&story=on'); await plays(p);
    await p.keyboard.press('Space'); await p.waitForTimeout(300); ok((await mode(p)) === 'loading' && /again/.test(await hint(p)), 'one key only asks', await hint(p));
    await p.keyboard.press('Space'); ok(await runs(p), 'the second skips'); ok(await gone(p), 'the film is gone'); await shut(p);
    const q = await open('&story=on'); await plays(q); await q.keyboard.press('Escape'); ok(await runs(q), 'Escape skips at once'); await q.waitForTimeout(400); ok((await mode(q)) === 'play', 'and does not open the pause', await mode(q));
    await shut(q);
  }),
  part('mouse', async () => {
    const p = await open('&story=on'); await plays(p); await p.mouse.click(500, 250); await p.waitForTimeout(300); ok((await mode(p)) === 'loading', 'one click only asks');
    await p.mouse.click(500, 250); ok(await runs(p), 'the second skips');
    await shut(p);
  }),
  part('pad', async () => {
    const p = await open('&story=on', (pg) => pg.addInitScript(() => {
      window.__b = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
      navigator.getGamepads = () => [{ connected: true, index: 0, id: 'test pad', mapping: 'standard', axes: [0, 0, 0, 0], buttons: window.__b }];
    }));
    await plays(p); const down = (on) => p.evaluate((v) => { window.__b[0].pressed = v; window.__b[0].value = +v; }, on);
    await down(true); await p.waitForTimeout(400); ok((await mode(p)) === 'loading', 'one button only asks'); await down(false); await p.waitForTimeout(200);
    await down(true); await p.waitForTimeout(300); ok((await mode(p)) === 'loading', 'the second still held: the game waits for its release'); await down(false); ok(await runs(p), 'then the run begins');
    await shut(p);
  }),
  part('missing', async () => {
    const p = await open('&story=on', (pg) => pg.route('**/story/*.mp4', (r) => r.abort())); ok(await runs(p), 'without its file the run begins all the same'); ok(!p.errs.length, 'no errors', p.errs.join('; '));
    await shut(p);
  }),
  part('stuck', async () => {
    const p = await open('&story=on', (pg) => pg.route('**/story/*.mp4', () => {})); const t = Date.now(); ok(await runs(p), 'a file that never arrives: the run begins after a while', `${((Date.now() - t) / 1000).toFixed(1)} s`);
    await shut(p);
  }),
  part('load', async () => { // skipped while the first depth still loads
    let go; const gate = new Promise((r) => { go = r; });
    const p = await open('&story=on&load=need', (pg) => pg.route('**/assets/models/brute*', async (r) => { await gate; await r.continue().catch(() => {}); }));
    await plays(p); await p.keyboard.press('Escape'); await gone(p); const st = await p.evaluate(() => `${window.__G.mode}/${document.getElementById('wait')?.classList.contains('on')}`);
    console.log('     skipped early:', st); go(); ok(await runs(p), 'the run begins once it is there');
    await shut(p);
  }),
  part('off', async () => {
    const p = await open(''); ok(!(await p.$('#story')) && await runs(p), 'the test browser sees no film unless it asks');
    await shut(p);
  }),
]);
await browser.close(); server.close();
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
