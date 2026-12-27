#!/usr/bin/env node
// Regression: the finale of the Archon's fight (ADR 0124). The marble columns are there and their bowls burn with the
// change; the drop of the song flashes once and fires every jet, all of them outside the floor, later beats follow; after
// his end the credits play Seraphfall's song to its last second, in step with it, and lead to the win screen; leaving
// early leaves nothing behind. The song itself must never change: Chris wants to keep music/bossdark.mp3 exactly as it is.
//   node tools/regress/archon-finale.mjs [root] [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')), shots = process.argv[3];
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
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };

const start = async (q) => {
  await page.evaluate(() => sessionStorage.clear()).catch(() => {}); // else the winner of the last fight resumes in the pause menu (ADR 0134)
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
const kill = () => page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; window.__G.player.iframes = 1e9; b.shield = 0; if (b.form === 2) b.act = 3; b.invuln = false; E.damageEnemy(b, 1e9, 'melee'); }); // act 3: before it a deadly blow only ends the act (ADR 0122)

const SONG_SHA = 'cf11aed9e45719909a8adf65bdb5e41838b103df38c60b92b88a96c1554f1899';
try {
  check(createHash('sha256').update(await readFile(path.join(root, 'music/bossdark.mp3'))).digest('hex') === SONG_SHA, "Seraphfall's song is untouched");
  await start(''); await arena();
  const c = await page.evaluate(() => { const G = window.__G, r = G.boss.arena; return G.built.pillars.filter((p) => p.position.x >= r.x && p.position.x < r.x + r.w && p.position.z >= r.y && p.position.z < r.y + r.h).map((p) => p.userData.kind); });
  check(c.length >= 6 && c.every(Boolean) && new Set(c).size > 1, `the sanctum stands on marble columns: ${c}`);
  await kill(); await until(() => window.__scene.state()?.t > 4.4); const lit = await page.evaluate(() => window.__pyro.state());
  check(lit.pillars.length === c.length && lit.pillars.every(([g, r]) => g > 0.4 && r < 0.05), `the flames of the change light their bowls ${JSON.stringify(lit.pillars[0])}`); await shot('bowls');
  await until(() => window.__G.boss.form === 2); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__pyro.state().burning === 0), 'no jet burns before the song');
  await page.evaluate(() => { const b = window.__G.boss; window.__flash = 0; const el = document.querySelector('#opening .of'); (function f() { window.__flash = Math.max(window.__flash, +el.style.opacity || 0); window.__burn = Math.max(window.__burn || 0, window.__pyro.state()?.burning || 0); requestAnimationFrame(f); })(); b.act = 2; b.invuln = false; b.hp = b.maxHp * 0.39; });
  await until(() => window.__G.boss.sing?.dropped); await page.waitForTimeout(600); await shot('pyro');
  const d = await page.evaluate(async () => { const D = await import('./js/dungeon.js'), G = window.__G, s = window.__pyro.state(); return { flash: window.__flash, burn: window.__burn, jets: s.jets.length, inside: s.jets.filter(([x, z]) => D.walkable(x, z)).length }; });
  check(d.flash > 0.5 && d.burn >= d.jets && d.jets === 24 && !d.inside, `the drop flashes and fires everything ${JSON.stringify(d)}`);
  await until(() => window.__pyro.state().burning === 0, null, 30000).catch(() => {}); // between two salvos
  await page.evaluate(() => { window.__burn = 0; }); await page.waitForTimeout(3000); const e = await page.evaluate(() => [window.__burn, document.querySelector('#opening .of').style.opacity]);
  check(e[0] > 0 && !+e[1], `later beats fire on, without a flash ${JSON.stringify(e)}`);
  // his end and the credits, watched to the last second
  await kill(); await until(() => window.__scene.state()?.t > 1.5); await page.waitForTimeout(600); check(await page.evaluate(() => window.__pyro.state().burning === 0), 'the pyro ends with him');
  await until(() => window.__credits.state(), null, 180000); const saved = await page.evaluate(() => [window.__G.mode, document.body.classList.contains('credits')]); check(saved[0] === 'credits' && saved[1], 'the credits run');
  await page.evaluate(() => { window.__white = 0; const el = document.querySelector('#credits .cf'); (function f() { window.__white = Math.max(window.__white, +el.style.opacity || 0); if (window.__credits.state()) requestAnimationFrame(f); })(); });
  await until(() => window.__credits.state().t > 14); const s1 = await page.evaluate(() => ({ ...window.__credits.state(), text: document.querySelector('#credits .croll').textContent.slice(0, 60), h: document.querySelector('#credits .croll').offsetHeight })); await shot('credits');
  check(s1.song !== null && Math.abs(s1.t - 4 - (s1.song - 46.75)) < 0.5 && s1.h > 300, `they follow the song ${JSON.stringify(s1)}`);
  await page.evaluate(() => { window.__shown = new Set(); (function f() { const s = window.__credits.state(); if (s) { if (s.parade.show > 0.5) window.__shown.add(s.names); requestAnimationFrame(f); } })(); });
  await page.evaluate(() => { window.__last = 0; (function f() { const s = window.__credits.state(); if (s) { window.__last = s.song ?? window.__last; requestAnimationFrame(f); } })(); });
  await until(() => window.__G.mode === 'win', null, 90000); const w = await page.evaluate(() => [window.__last, document.getElementById('win').classList.contains('show'), document.body.className]);
  const cast = await page.evaluate(() => [...window.__shown]); check(cast.length === 9 && cast.at(-1) === 'Seraphfall', `the cast takes its bow, eight groups ${JSON.stringify(cast)}`);
  check(await page.evaluate(() => window.__white) > 0.9, 'the drop of the credits flashes');
  check(w[0] > 88.5, `the song plays to its end (${w[0].toFixed(1)} s)`); check(w[1] && !/opening|credits/.test(w[2]), `then the run is won, and nothing is left over (${w[2]})`);
  // quick: none of it stands in the way
  await start('&opening=off'); await arena(); await kill(); await until(() => window.__G.boss.form === 2); await kill(); await until(() => ['win', 'credits'].includes(window.__G.mode), null, 180000);
  check(await page.evaluate(() => window.__G.mode === 'win'), 'with ?opening=off there are no credits');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0], JSON.stringify(await page.evaluate(() => ({ m: window.__G?.mode, s: window.__scene?.state(), c: window.__credits?.state() })).catch(() => 0))); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
