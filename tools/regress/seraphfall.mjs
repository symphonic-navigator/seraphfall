#!/usr/bin/env node
// Seraphfall's three acts (js/seraphfall.js, ADR 0122), in the boss test: the acts begin at their life, the pools of light
// die one by one, a deadly blow in act 1 only ends the act, nothing hurts it in the silence, and the song is where the
// fight is: its breath, then the drop, then looping in its full part.   node tools/regress/seraphfall.mjs [shot_dir]   (ROOT = another tree)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => { // with ranges: a song can only be sought in when the server serves parts
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  const h = { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'accept-ranges': 'bytes' }, m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (m) { const a = +m[1], z = m[2] ? +m[2] : body.length - 1; res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${z}/${body.length}` }); res.end(body.subarray(a, z + 1)); } else { res.writeHead(200, h); res.end(body); }
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 120000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
const state = () => page.evaluate(async () => { const b = window.__G.boss, A = await import('./js/audio.js'); return { act: b.act, form: b.form, frac: b.hp / b.maxHp, inv: b.invuln, song: A.songAt('bossdark'), t: b.sing?.t, at: b.sing?.at, dropped: !!b.sing?.dropped, out: (b.pools || []).filter((p) => p.out).length, red: (b.pools || []).filter((p) => p.red).length, dead: b.dead }; });
const SONG_END = 76.68; // plus one slow frame, as for the drop
const life = (f) => page.evaluate(async (f) => { const E = await import('./js/entities.js'), b = window.__G.boss; b.shield = 0; b.hp = Math.round(b.maxHp * f) + 1; E.damageEnemy(b, 5, 'myth'); }, f);
const start = async () => {
  await page.evaluate(() => window.__trial.boss('seraphfall'));
  await until(() => { const G = window.__G; return G.mode === 'play' && G.trial?.boss === 'seraphfall' && G.trial.t0 != null && !G.trial.ended && G.boss; }); await page.waitForTimeout(500);
  await page.evaluate(() => { const G = window.__G; G.god = true; G.player.pos.set(G.boss.pos.x, 0, G.boss.pos.z + 5); });
  // the song's first position as it sets in, at the third flame (ADR 0123) (a slow page plays far into it before act 1)
  await until(() => window.__scene.state()?.t >= window.__scene.CHANGE.song + 0.01); const first = await page.evaluate(async () => { const { trackPos } = await import('./js/audio.js'); return { song: trackPos('bossdark').t, fall: window.__G.boss.transT }; });
  await until(() => window.__G.boss.form === 2); return first;
};
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&opening=off`);
  await until(() => window.__G?.mode === 'title' && window.__trial); await page.mouse.click(640, 700);
  await start(); let s = await state(); await page.waitForTimeout(1200); await shot('act1');
  check(s.act === 1 && s.out === 0 && !s.inv, `act 1 ${JSON.stringify(s)}`);
  await life(0.69); await until(() => window.__G.boss.act === 2); await page.waitForTimeout(500); s = await state(); await shot('act2-start');
  check(s.act === 2 && s.inv, `act 2 at 70 %, unhurt while it begins ${JSON.stringify(s)}`);
  await until(() => !window.__G.boss.invuln); await life(0.5); await page.waitForTimeout(900); s = await state(); check(s.out === 3, `three of four pools dead at half its life (${s.out})`);
  await until(() => window.__G.boss.hidden && window.__G.boss.ai.pat === 'dark'); await page.waitForTimeout(500); await shot('act2-dark');
  await life(0.39); await until(() => window.__G.boss.act === 3); await page.waitForTimeout(700); s = await state(); await shot('act3-silence');
  check(s.inv && !s.dropped, 'nothing hurts it in the silence'); check(s.song === null || (s.song > 46.5 && s.song < 50.1), `the song is in its breath (${s.song})`); const heard = s.song !== null;
  await until(() => window.__G.boss.sing.dropped); s = await state(); await shot('act3-drop');
  check(!s.inv && s.red === 4, 'the drop: red light, it can be hurt'); check(!heard || (s.at >= 50 && s.at < 50.01 + 1.2), `the drop falls on the song's drop, within a (slow) frame (${s.at})`);
  for (let i = 0; i < 4; i++) { await page.waitForTimeout(1300); await shot(`act3-${i}`); }
  if (heard) { let lo = 99, hi = 0; for (let i = 0; i < 160; i++) { const t = (await state()).song; if (t !== null) { lo = Math.min(lo, t); hi = Math.max(hi, t); } await page.waitForTimeout(180); } check(lo > 49.9 && hi < SONG_END + 1.2 && hi - lo > 20, `the full part loops (${lo.toFixed(1)} to ${hi.toFixed(1)} s)`); } else console.log('note: no sound here, the song was not checked');
  await life(0); await until(() => window.__G.boss.dead); check(true, 'it falls in act 3'); await page.waitForTimeout(1500); await shot('death');
  // a single blow in act 1: the last act comes all the same, and the song starts from the top
  await until(() => window.__G.trial?.ended, null, 300000); const again = await start(); check(again.song < 8, `a second try starts the song again (${JSON.stringify(again)})`);
  await page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; E.damageEnemy(b, 1e7, 'myth'); });
  s = await state(); check(!s.dead && s.act === 3 && Math.abs(s.frac - 0.4) < 0.01, `a deadly blow in act 1 leads to the last act ${JSON.stringify(s)}`);
  check(!errors.length, `no page errors (${errors.length})`);
} catch (e) { fail++; console.log('FAIL', e.message); await shot('fail'); }
await browser.close(); server.close(); console.log(fail ? `${fail} FAILED` : 'all good'); process.exit(fail ? 1 : 0);
