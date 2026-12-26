#!/usr/bin/env node
// Regression: one game at a time (ADR 0129). With the game open in two windows the first one plays on and the second stands
// still; a click there takes the place, and the first stands still, silent, and doesn't save any more.
//   node tools/regress/one-game.mjs [root]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''); // the song is entered in its middle
  if (m) { const a = +m[1], z = m[2] ? +m[2] : body.length - 1; res.writeHead(206, { 'content-type': types[path.extname(p)], 'content-range': `bytes ${a}-${z}/${body.length}`, 'accept-ranges': 'bytes', 'content-length': z - a + 1 }); res.end(body.subarray(a, z + 1)); return; }
  res.writeHead(200, { 'accept-ranges': 'bytes', 'content-length': body.length, 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext()).newPage({ viewport: { width: 640, height: 360 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 60000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });


const url = `http://localhost:${server.address().port}/?dev=1&wisp=off`;
const away = (p) => p.evaluate(async () => (await import('./js/onegame.js')).gameAway());
const ready = (p) => p.waitForFunction(() => window.__G?.mode === 'title' && window.__dbg, null, { timeout: 60000 });
const timeOf = async (p) => { const a = await p.evaluate(() => window.__G.time); await p.waitForTimeout(1500); return (await p.evaluate(() => window.__G.time)) - a; };
const run = async (p) => { await p.evaluate(() => { window.__dbg.run('bow'); document.getElementById('title').classList.remove('show'); }); await p.waitForFunction(() => window.__G.mode === 'play'); };
try {
  await page.goto(url); await ready(page); await run(page);
  check(!await away(page) && await timeOf(page) > 0, 'alone, the game runs');
  const two = await page.context().newPage(); two.on('pageerror', (e) => errors.push(e.message));
  await two.goto(url); await two.waitForFunction(() => document.querySelector('#elsewhere.show'), null, { timeout: 60000 });
  check(await away(two) && !await away(page) && await timeOf(page) > 0, 'a second window stands still, the first plays on');
  await ready(two).catch(() => {});
  const nav = two.waitForNavigation({ timeout: 60000 }); await two.mouse.click(300, 180); await nav; await ready(two);
  await page.waitForFunction(() => document.querySelector('#elsewhere.show'), null, { timeout: 20000 });
  check(!await away(two) && await away(page), 'a click takes the place');
  check(await timeOf(page) === 0, 'the first game stands still');
  const s = await page.evaluate(async () => { const A = await import('./js/audio.js'), S = await import('./js/save.js'); return [A.AudioState.away, S.saveNow()]; });
  check(s[0] && s[1] === false, 'it is silent and saves nothing');
  await two.close(); await page.keyboard.press('Enter'); await page.waitForFunction(() => performance.now() < 60000 && window.__G?.mode === 'pause' && !document.querySelector('#elsewhere'), null, { timeout: 60000 });
  check(!await away(page), 'with the other window closed, Enter brings it back, into the pause menu of its run');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
