#!/usr/bin/env node
// Regression: the song of the Archon's first form never breaks off (ADR 0128). Plays every attack of the form and reads how
// loud the song is all the while; only the cracking of the mask may silence it, once.
//   node tools/regress/boss-music.mjs [root]     (serves the repo itself; needs playwright, see tools/lab)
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
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 60000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });

const start = async (q) => {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off${q}`);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => { window.__dbg.run('bow'); document.getElementById('title').classList.remove('show'); });
  await until(() => window.__G.mode === 'play');
};
const arena = async () => {
  await page.evaluate(() => { for (const id of ['win', 'dead']) document.getElementById(id).classList.remove('show'); window.__dbg.arena(); });
  await until(() => window.__G.mode === 'opening' || (window.__G.mode === 'play' && window.__G.boss?.active));
  for (let i = 0; i < 40 && await page.evaluate(() => window.__G.mode === 'opening'); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); }
  await until(() => window.__G.mode === 'play' && window.__G.boss?.active && window.__G.boss.model.rigged);
};

try {
  await page.addInitScript(() => { const A = window.Audio; window.__tracks = []; window.Audio = function (u) { const a = new A(u); a._u = u; window.__tracks.push(a); return a; }; });
  await start('&opening=off'); await arena();
  await page.evaluate(() => { const G = window.__G; (function f() { G.player.iframes = 1e9; G.player.hp = G.player.stats.maxHp; requestAnimationFrame(f); })(); });
  const loud = () => page.evaluate(() => Math.max(...window.__tracks.filter((a) => /boss\.mp3/.test(a._u) && !a.paused).map((a) => a.volume), 0));
  await until(() => window.__tracks.some((a) => /boss\.mp3/.test(a._u) && a.volume > 0.2)); await page.waitForTimeout(4000);
  const full = await loud(); check(full > 0.2, `the song plays (${full.toFixed(2)})`);
  for (const pat of ['burst', 'rain', 'charge', 'spiral', 'hymn', 'lances', 'cross', 'summon']) {
    const low = await page.evaluate((p) => new Promise((done) => {
      const b = window.__G.boss, t0 = performance.now(); let low = 1; Object.assign(b.ai, { pat: p, last: p, pt: 0, n: 0, t: 0 });
      (function f() { low = Math.min(low, Math.max(...window.__tracks.filter((a) => /boss\.mp3/.test(a._u) && !a.paused).map((a) => a.volume), 0)); if (performance.now() - t0 < 3500) requestAnimationFrame(f); else done(low); })();
    }), pat);
    check(low > full * 0.95, `${pat}: the song stays up (${(low / full * 100).toFixed(0)} %)`);
  }
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0]); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
