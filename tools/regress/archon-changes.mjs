#!/usr/bin/env node
// Regression: the Archon's two changes (js/archonscenes.js, ADR 0123). Into Seraphfall and back: the hero is held and
// can't be hurt, afterwards camera, light, HUD and control are as in play; the second time one press skips it; the last
// words stand on the screen and the run is won; with ?opening=off both are quick and never hold the hero.
//   node tools/regress/archon-changes.mjs [root] [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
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
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 60000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };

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
const kill = () => page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; window.__G.player.iframes = 1e9; b.shield = 0; if (b.form === 2) b.act = 3; b.invuln = false; E.damageEnemy(b, 1e9, 'melee'); }); // act 3: before it a deadly blow only ends the act (ADR 0122)
const held = () => page.evaluate(async () => {
  const E = await import('./js/entities.js'), G = window.__G, p = G.player, h = p.hp; p.iframes = 0; E.damagePlayer(50, G.boss.pos.x, G.boss.pos.z); p.iframes = 1e9; // the fight in between is not what is tested
  return { hurt: h - p.hp, x: p.pos.x, z: p.pos.z, ...window.__scene.state(), hud: document.body.classList.contains('opening') };
});
const credits = async () => { await until(() => window.__credits.state()?.t > 1.8); await page.keyboard.press('Enter'); await until(() => window.__G.mode === 'win'); }; // archon-finale.mjs tests them
const free = () => page.evaluate(() => { const G = window.__G, b = G.boss; return { zoom: G.camera.zoom, hud: !document.body.classList.contains('opening'), scene: window.__scene.state(), form: b.form, inv: !!b.invuln, crawler: b.model.stage, wings: b.model.wings.children.length }; });
try {
  await start(''); await arena();
  const w0 = await page.evaluate(() => window.__G.boss.model.wings.children.length);
  // into Seraphfall, the first time
  await kill(); await until(() => window.__scene.state()?.t > 1); await page.keyboard.down('KeyD');
  const h0 = await held(); await until(() => window.__scene.state()?.t > 4); await page.keyboard.press('Enter'); const h1 = await held(); await page.keyboard.up('KeyD');
  check(h0.kind === 'change' && h0.held && h0.hud && !h0.hurt && !h1.hurt, `the change holds the hero, who can't be hurt ${JSON.stringify(h1)}`);
  check(Math.hypot(h1.x - h0.x, h1.z - h0.z) < 0.05, 'he does not walk during it'); await shot('change');
  await page.waitForTimeout(300); check(await page.evaluate(() => window.__scene.state()?.kind === 'change'), 'the first time a press does not skip it');
  await until(() => !window.__scene.state()); const f = await free();
  check(f.form === 2 && f.crawler === 2 && !f.inv && f.hud && Math.abs(f.zoom - 1) < 0.01, `Seraphfall fights, camera and HUD are back ${JSON.stringify(f)}`); await shot('seraphfall');
  // and back
  await kill(); await until(() => window.__scene.state()?.t > 7); const h2 = await held(), d = await free();
  check(h2.kind === 'death' && h2.held && !h2.hurt && d.wings === w0, `his end holds the hero, and the Archon has his wings again (${d.wings} of ${w0})`);
  const q = await page.evaluate(() => ({ text: document.querySelector('#opening .oq').textContent, low: document.getElementById('opening').classList.contains('low') }));
  check(q.text.length > 3 && q.low, `the last words stand at the bottom ${JSON.stringify(q)}`); await shot('last-words');
  // the farewell takes its time (Chris, 2026-12-26): silence after the words, then the gold, then the credits
  await until(() => window.__scene.state()?.t > 12); const s = await page.evaluate(() => ({ there: window.__G.boss.model.group.visible, op: +document.querySelector('#opening .oq').style.opacity || 0, t: window.__scene.state().t })); check(s.there, `he still stands there after his words ${JSON.stringify(s)}`); await shot('silence');
  await until(() => window.__scene.state()?.t > 16.5); const v = await page.evaluate(() => ({ mode: window.__G.mode, there: window.__G.boss.model.group.visible, ...window.__scene.state() })); check(v.mode === 'play' && v.held && !v.there, `the gold hangs in the air, the hero still held ${JSON.stringify(v)}`); await shot('gold');
  await until(() => window.__G.mode === 'credits' || !document.body.classList.contains('opening')); const w = await page.evaluate(() => window.__G.boss.deathT); check(w > 20, `the credits wait for it (${w.toFixed(1)} s)`);
  await credits(); check(await page.evaluate(() => document.getElementById('win').classList.contains('show')), 'the run is won');
  // the second time: one press
  await arena(); const c = await page.evaluate(() => ({ form: window.__G.boss.form, scene: window.__scene.state(), zoom: window.__G.camera.zoom })); check(!c.scene && c.form !== 2 && c.zoom === 1, `a new fight starts clean ${JSON.stringify(c)}`);
  await kill(); await until(() => window.__scene.state()?.t > 1.4); await page.keyboard.press('Enter'); await until(() => !window.__scene.state(), null, 4000);
  const g = await free(); check(g.form === 2 && g.crawler === 2 && !g.inv && g.hud, `one press skips the change, with the same end ${JSON.stringify(g)}`);
  await kill(); await until(() => window.__scene.state()?.t > 1.6); await page.keyboard.press('Enter'); await until(() => window.__scene.state()?.t >= 14); await page.keyboard.press('Enter'); await until(() => window.__G.mode === 'credits', null, 4000); await credits(); check(true, 'one press skips to the gold, the next to the credits');
  // quick: never held
  await start('&opening=off'); await arena(); await kill(); await until(() => window.__scene.state()?.t > 1); const o = await page.evaluate(() => [window.__scene.state().held, document.body.classList.contains('opening'), window.__G.camera.zoom]);
  const t0 = await page.evaluate(() => window.__G.time); await until(() => !window.__scene.state()); const len = await page.evaluate(() => window.__G.time) - t0;
  check(!o[0] && !o[1] && o[2] === 1 && len < 4.5, `with ?opening=off the change is quick and holds nobody (${len.toFixed(1)} s) ${o}`);
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0], JSON.stringify(await page.evaluate(() => ({ m: window.__G?.mode, s: window.__scene?.state() })).catch(() => 0))); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
