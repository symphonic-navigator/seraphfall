#!/usr/bin/env node
// Regression: the Archon's depth rolls omens like every other depth and all of them end when his fight begins (ADR 0114).
// Checks: the roll (with and without the build mark of older depths), foes / light / hero stats before and after the
// fight begins, marks on the floor, chips and toast, the key's omen, that nothing brings them back mid-fight, the save.
//   node tools/regress/archon-omens.mjs [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
try {
  await page.goto(url + '?nosave&wisp=off&pet=off&opening=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  const rolls = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js');
    window.__dbg.goto(8, 4242); G.god = true;
    const out = { mark: !!G.levelBuild.d8, here: [...G.mods], n: 0, two: 0, dark: 0, old: 0 };
    for (let i = 0; i < 300; i++) { const r = m.rollModifiers(8, true); if (r.length) out.n++; if (r.filter((k) => m.MODIFIERS[k].kind !== 'boon').length === 2) out.two++; if (r.includes('darkness')) out.dark++; }
    delete G.levelBuild.d8;
    for (let i = 0; i < 100; i++) out.old += m.rollModifiers(8, true).length;
    out.oldKey = m.keyOmen(); G.levelBuild.d8 = 1;
    return out;
  });
  check(rolls.mark && rolls.here.length >= 2, `a new depth 8 has omens (${rolls.here.join(', ')})`);
  check(rolls.n === 300 && rolls.two === 300 && rolls.dark > 10, `two curses on every roll, Lights Out among them (${rolls.dark} of 300)`);
  check(rolls.old === 0 && rolls.oldKey === null, 'a depth 8 built before ADR 0114 keeps having none, the key stirs none there');

  const key = await page.evaluate(async () => { const m = await import('./js/modifiers.js'); m.setModifiers(['frenzy']); return { id: m.keyOmen(), n: window.__G.mods.length }; });
  check(key.id && key.n === 2, `the key stirs an omen on depth 8 (${key.id})`);

  const state = () => page.evaluate(() => { const G = window.__G, f = G.enemies.filter((e) => e.sid !== undefined && !e.dead);
    return { mods: [...G.mods], dim: G.skyDim, sun: G.sun.intensity, own: G.biome.sunI, dist: G.plight.distance, speed: G.player.stats.speed, regen: G.player.stats.manaRegen,
      hp: f.reduce((a, e) => a + e.hp / e.maxHp, 0) / f.length, maxHp: f.reduce((a, e) => a + e.maxHp, 0), foeSpeed: f.reduce((a, e) => a + e.speed, 0), n: f.length }; });
  const settle = () => page.waitForTimeout(1500);
  // the same depth without omens, then under them
  await page.evaluate(() => { window.__dbg.goto(8, 4242); window.__G.god = true; window.__dbg.mods(); });
  await settle(); const plain = await state();
  await page.evaluate(async () => {
    const G = window.__G;
    window.__dbg.mods('frenzy', 'ironhide', 'darkness', 'haste', 'arcane', 'volatile');
    G.player.boost = { hoard: 40 };
  });
  await settle();
  await page.evaluate(() => { for (const e of window.__G.enemies) if (e.sid !== undefined) e.hp = Math.round(e.maxHp / 2); });
  const under = await state();
  const near = (a, b, tol = 0.01) => Math.abs(a / b - 1) < tol;
  check(under.maxHp > plain.maxHp * 1.2 && near(under.foeSpeed, plain.foeSpeed * 1.3) && under.dim === 1 && under.speed > plain.speed * 1.1, 'the omens hold on depth 8 (foe life and speed, light, hero)');
  if (shots) await page.screenshot({ path: path.join(shots, 'before.png') });
  // the software renderer is slow: messages stay ten times longer so they can be read, a shot freezes the chips mid-way
  await page.evaluate(() => { const st = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => st(f, ms >= 2500 ? ms * 10 : ms, ...a); });
  if (shots) await page.addStyleTag({ content: '#mods.over .mod{animation-delay:-1.4s!important;animation-play-state:paused!important}#banner.show{animation-delay:-1.2s!important;animation-play-state:paused!important}' });
  // a death burst is about to go off as the hero steps into the arena
  const began = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js'), b = G.boss;
    const foe = G.enemies.find((e) => e.sid !== undefined && !e.dead);
    m.modEnemyKill(foe);
    const marks = G.telegraphs.filter((t) => t.omen && !t.dead).length;
    G.player.pos.x = b.pos.x; G.player.pos.z = b.pos.z + 5; G.player.iframes = 99;
    return { marks };
  });
  await page.waitForFunction(() => window.__G.bossActive, null, { timeout: 60000, polling: 50 });
  const cue = await page.evaluate(() => ({ chips: document.querySelectorAll('#mods.over .mod').length, toast: document.getElementById('toasts')?.textContent || '', banner: document.querySelector('#banner h2')?.textContent,
    marks: window.__G.telegraphs.filter((t) => t.omen && !t.dead).length }));
  if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(shots, 'silenced.png') }); }
  const after = await state();
  check(began.marks === 1 && cue.marks === 0, 'an omen\'s mark on the floor goes out');
  check(cue.chips === 7 && /silences every omen/.test(cue.toast) && /Archon/.test(cue.banner), `the hero sees them end: ${cue.chips} chips burn away, "${cue.toast.slice(0, 60)}…"`);
  check(!after.mods.length && after.dim === 0 && after.sun === plain.sun && after.dist === plain.dist, 'no omen left, heaven\'s light is back');
  check(near(after.maxHp, plain.maxHp) && near(after.foeSpeed, plain.foeSpeed), `foes are as without omens (life ${under.maxHp} -> ${after.maxHp}, plain ${plain.maxHp})`);
  check(near(after.hp, 0.5, 0.03), `and keep their share of life (${after.hp.toFixed(2)})`);
  check(after.speed === plain.speed && after.regen === plain.regen, 'hero stats as without omens');
  const back = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js'), s = await import('./js/save.js');
    m.setModifiers(['frenzy']); const a = G.mods.length; const k = m.keyOmen(); m.rollModifiers(8, true);
    return { a, k, r: G.mods.length, fountain: m.hasMod('hoard'), saved: s.depthRecord()?.mods };
  });
  check(!back.a && back.k === null && !back.r && !back.fountain && back.saved?.length === 0, 'nothing brings them back mid-fight, the save has none');
  await page.waitForFunction(() => !document.querySelector('#mods .mod'), null, { timeout: 60000 });
  check(true, 'the chips are gone afterwards');
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
