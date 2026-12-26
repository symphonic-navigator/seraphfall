#!/usr/bin/env node
// Regression: the music per area (ADR 0125, 0126). The title theme plays in the menus. Every track's files exist, the town plays one song by day and one by night,
// a track with `files` moves on to the next song at its seam and comes round again, a track without them loops its own.
//   node tools/regress/music.mjs   (serves the repo itself, with ranges, so that seeking works; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const missing = [];
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { if (p.includes('/music/')) missing.push(p); res.writeHead(404); res.end(); return; }
  const type = types[path.extname(p)] || 'application/octet-stream', m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (!m) { res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': body.length }); res.end(body); return; }
  const a = +m[1], b = m[2] ? +m[2] : body.length - 1;
  res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${body.length}`, 'content-length': b - a + 1 });
  res.end(body.subarray(a, b + 1));
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const song = () => page.evaluate(() => window.__dbg.song());
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 40000 }).then(() => true, () => false);
// jump to the seam and wait until `name` has taken over and really plays
const seamTo = async (name) => {
  await until(() => window.__dbg.song().dur > 0);
  await page.evaluate(() => window.__dbg.seam(1));
  return until((n) => { const s = window.__dbg.song(); return s.song === n && s.t > 4 && s.t < 60; }, name);
};
// from the title into depth 1
const enterGame = async () => {
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
  }
};
let s;
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  await until(() => window.__G.mode === 'title');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
  check(await until(() => { const s = window.__dbg.song(); return s.track === 'title' && s.t > 1; }), 'the title screen plays its theme');
  check(await seamTo('title'), 'the title theme loops');
  await page.keyboard.press('Enter');
  await until(() => window.__G.mode === 'class');
  s = await song();
  check(s.track === 'title' && s.t > 4, 'it plays on while the hero is chosen');
  await enterGame();
  s = await song();
  check(s.track === 'forest' && s.song === 'forest', `depth 1 starts with the forest's first song (${s.track}/${s.song})`);
  check(await seamTo('forest2'), 'at the seam the playlist moves on to its second song');
  check(await seamTo('forest3'), 'then to its third');
  check(await seamTo('forest'), 'and comes round to the first again');

  await page.evaluate(() => { window.__dbg.weather(0.5); window.__dbg.town(); });
  await until(() => window.__G.mode === 'play' && window.__G.map?.isTown);
  check((await song()).track === 'town', 'the town plays the day song at noon');
  await page.evaluate(() => window.__dbg.weather(0.9));
  check(await until(() => window.__dbg.song().track === 'townnight'), 'after sunset it changes to the night song');
  check(await until(() => window.__dbg.song().t > 1), 'the night song really plays');
  check(await seamTo('townnight'), 'a track without a playlist loops its own song');
  await page.evaluate(() => window.__dbg.weather(0.3));
  check(await until(() => window.__dbg.song().track === 'town'), 'after sunrise it changes back');
  for (const [depth, id] of [[5, 'hell'], [7, 'heaven']]) {
    await page.evaluate((d) => window.__dbg.goto(d), depth);
    await until((n) => window.__dbg.song().track === n, id);
    check(await seamTo(id + '2') && await seamTo(id), `depth ${depth} alternates its two songs (${id})`);
  }
  await page.keyboard.press('Escape');
  await until(() => window.__G.mode === 'pause');
  await page.evaluate(() => [...document.querySelectorAll('#pause .opt')].find((o) => /quit to title/i.test(o.textContent)).click());
  check(await until(() => window.__G.mode === 'title' && window.__dbg.song().track === 'title'), 'back on the title screen the theme returns');
  // the forest's last song was its first one: a page opened anew goes on with the second, the next one with the third
  for (const want of ['forest2', 'forest3']) {
    await page.goto(url + '?nosave&dev=1');
    await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
    await enterGame();
    check(await until((n) => { const s = window.__dbg.song(); return s.song === n && s.t > 1; }, want), `after a reload the forest goes on with ${want}`);
  }
  check(!missing.length, `every music file exists ${missing.join(' ')}`);
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
