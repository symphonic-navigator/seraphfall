#!/usr/bin/env node
// Smoke test: achievements (ADR 0066). A fresh browser shows "0 of N" on the title; a real run earns the depth
// it stands on, legendary gem pairs and refine tiers from the bag, the path's victory and the Apotheosis; a run
// with a debug cheat earns nothing more; everything survives a reload and shows on the title's screen.
//   node tools/regress/achievements.mjs [shot_dir]   (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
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
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
  await page.goto(url + '?wisp=off&opening=off');
  await page.waitForFunction(() => window.__G && window.__ach && window.__G.mode === 'title', null, { timeout: 90000 });
  const total = await page.evaluate(() => window.__ach.list().length);
  check(total === 92, `92 achievements listed (${total})`);
  const titleTxt = await page.evaluate(() => document.getElementById('titleMenu').textContent);
  check(/Achievements\s*0 of 92 earned/.test(titleTxt), `title menu offers Achievements, 0 of 92 (${titleTxt.replace(/\s+/g, ' ')})`);

  // a real run: New hero -> class select -> start
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 10000 });
  await page.evaluate(() => { for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } window.__dbg.god?.(); });
  await page.waitForTimeout(1600);
  let got = await page.evaluate(() => window.__ach.got());
  check(got.includes('depth.1'), `depth 1 earned in a real run (${got.join(',')})`);

  // a legendary gem in the bag at Empyrean: its pair and all three refine tiers
  await page.evaluate(async () => {
    const data = await import('./js/data.js');
    const gm = data.makeLegendaryGem(1, 6); gm.gem = 'ruby'; gm.gem2 = 'topaz';
    data.bagAdd(window.__G.player.bag, gm, 99);
  });
  await page.waitForTimeout(1300);
  got = await page.evaluate(() => window.__ach.got());
  check(got.includes('leg.ruby-topaz'), 'legendary Ruby-Topaz earned');
  check(['refine.4', 'refine.5', 'refine.6'].every((x) => got.includes(x)), 'refine IV, V, VI earned');
  const toastTxt = await page.evaluate(() => document.getElementById('toasts').textContent);
  check(/Achievement:/.test(toastTxt), `a toast announces it (${toastTxt.slice(0, 80)})`);

  // the old ones: each slain boss counts, all four of a difficulty count once more, the Hardcore twin only in Hardcore
  const old = (dead, hc) => page.evaluate(async ([d, h]) => {
    const G = window.__G; G.run.uniques = { seen: {}, dead: d }; const was = G.run.hardcore; G.run.hardcore = h;
    await new Promise((r) => setTimeout(r, 1500)); G.run.hardcore = was;
    return window.__ach.got().filter((x) => /^(boss|four|hc\.four)/.test(x)).sort().join();
  }, [dead, hc]);
  let o = await old({ '0:2': 'sexton', '0:4': 'tithe', '1:6': 'concord', '1:8': 'recorder' }, false);
  check(o === 'boss.concord,boss.recorder,boss.sexton,boss.tithe', `four old ones over two difficulties are four bosses, not a full set (${o})`);
  o = await old({ '0:2': 'moth', '0:4': 'tithe', '0:6': 'concord', '0:8': 'herald' }, false);
  check(/four\.normal/.test(o) && !/hc\.four/.test(o), `all four of Normal earn the set, also with bosses that left the game (ADR 0151), without the Hardcore twin (${o})`);
  o = await old({ '0:2': 'moth', '0:4': 'tithe', '0:6': 'concord', '0:8': 'herald' }, true);
  check(/hc\.four\.normal/.test(o), 'a Hardcore run earns the twin');
  got = await page.evaluate(() => window.__ach.got());

  // a cheat ends the earning
  let n0 = got.length;
  await page.evaluate(async () => {
    const data = await import('./js/data.js'), ach = await import('./js/achievements.js');
    ach.cheated();
    const gm = data.makeLegendaryGem(1, 3); gm.gem = 'emerald'; gm.gem2 = 'sapphire';
    data.bagAdd(window.__G.player.bag, gm, 99);
  });
  await page.waitForTimeout(1300);
  got = await page.evaluate(() => window.__ach.got());
  check(got.length === n0 && !got.includes('leg.emerald-sapphire'), 'after a debug cheat nothing more is earned');

  await page.evaluate(() => { delete window.__G.run.cheat; });

  // the Archon falls on Judgement, thoroughly: the path's victory and the Apotheosis
  const path0 = await page.evaluate(async () => {
    const data = await import('./js/data.js');
    data.RUN.tier = 2; data.RUN.diff = data.DIFFICULTIES[2];
    window.__G.boss = { dead: true, apotheosis: true, thorough: true };
    window.__dbg.win();
    return window.__G.player.path;
  });
  got = await page.evaluate(() => window.__ach.got());
  check(got.includes(`win.${path0}.judgement`), `victory ${path0} on Judgement earned`);
  check(got.includes('apotheosis'), 'Apotheosis earned');

  check(!got.includes('infernum'), 'the hardest one is still missing');

  // the inferno within (ADR 0152): three full clears by one Hardcore hero; the record goes along through save and ascent
  const four = (t) => ({ [`${t}:2`]: 'sexton', [`${t}:4`]: 'tithe', [`${t}:6`]: 'concord', [`${t}:8`]: 'recorder' });
  const all = { ...four(0), ...four(1), ...four(2) };
  const win = (tier, { hc = true, thorough = true, dead = all, full, cheat } = {}) => page.evaluate(async (o) => {
    const data = await import('./js/data.js'), G = window.__G;
    data.RUN.tier = o.tier; data.RUN.diff = data.DIFFICULTIES[o.tier];
    G.mode = 'play'; document.getElementById('win').classList.remove('show');
    G.boss = { dead: true, thorough: o.thorough, secret: o.thorough };
    G.run.hardcore = o.hc; G.run.uniques = { seen: {}, dead: o.dead };
    if (o.full) G.run.full = o.full; else delete G.run.full;
    if (o.cheat) G.run.cheat = true; else delete G.run.cheat;
    window.__dbg.win();
    for (let i = 0; i < 100 && G.mode !== 'win'; i++) await new Promise((r) => setTimeout(r, 100));
    const s = window.__save.load(window.__save.SAVE.slot);
    return { mode: G.mode, full: (G.run.full || []).join(), kept: (s?.run.full || []).join(), got: window.__ach.got().includes('infernum'), text: document.querySelector('#winText .crown')?.textContent || '' };
  }, { tier, hc, thorough, dead, full, cheat });
  let w = await win(0, { hc: false });
  check(!w.full && !w.text, `a hero with checkpoints is not on the road ${JSON.stringify(w)}`);
  w = await win(0, { thorough: false });
  check(!w.full && /closed/.test(w.text), `an elite left standing closes the road, and the win screen says so (${w.text})`);
  w = await win(0, { dead: { '0:2': 'sexton', '0:4': 'tithe', '0:6': 'concord' } });
  check(!w.full && /closed/.test(w.text), 'so does an old one left standing');
  w = await win(0, { cheat: true });
  check(!w.full && !w.kept, 'a cheated clear does not count');
  w = await win(0);
  check(w.kept === 'normal' && /1 of 3/.test(w.text), `Normal to the full is kept with the waiting winner ${JSON.stringify(w)}`);
  if (shots) await page.screenshot({ path: `${shots}/crown-win.png` });
  w = await win(2, { full: ['normal'] });
  check(!w.got && !w.text, `Judgement without a full Nightmare earns nothing ${JSON.stringify(w)}`);
  w = await win(1, { full: ['normal'] });
  check(w.kept === 'normal,nightmare' && /2 of 3/.test(w.text) && !w.got, `Nightmare is the second ${JSON.stringify(w)}`);
  // the real way on: ascend from the win screen, save, and the record is still there
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__G.mode === 'play', null, { timeout: 90000 });
  const asc = await page.evaluate(() => { window.__save.now(); return { run: (window.__G.run.full || []).join(), saved: (window.__save.load().run.full || []).join(), hc: window.__G.run.hardcore }; });
  check(asc.run === 'normal,nightmare' && asc.saved === asc.run && asc.hc, `ascending keeps the record ${JSON.stringify(asc)}`);
  if (shots) {
    await page.evaluate(async () => { const A = await import('./js/achievements.js'); window.__G.mode = 'title'; A.openAch(); document.querySelector('.achGrid.crown').scrollIntoView(); });
    await page.waitForTimeout(400); await page.screenshot({ path: `${shots}/crown-road.png` });
    await page.evaluate(() => { document.getElementById('ach').classList.remove('show'); window.__G.mode = 'play'; });
  }
  w = await win(2, { full: ['normal', 'nightmare'] });
  check(w.got && /vanquished/.test(w.text), `the third full clear earns Infernum in te devicisti ${JSON.stringify(w)}`);
  if (shots) await page.screenshot({ path: `${shots}/crown-won.png` });
  got = await page.evaluate(() => window.__ach.got());

  n0 = got.length;

  // reload: kept, shown on the title and its screen
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__ach && window.__G.mode === 'title', null, { timeout: 90000 });
  const t2 = await page.evaluate(() => document.getElementById('titleMenu').textContent);
  check(t2.includes(`${n0} of 92`), `title shows ${n0} of 92 after a reload`);
  await page.evaluate(() => { const o = [...document.querySelectorAll('#titleMenu .opt')].find((x) => x.textContent.startsWith('Achievements')); o.click(); });
  await page.waitForTimeout(300);
  const scr = await page.evaluate(() => ({ mode: window.__G.mode, tiles: document.querySelectorAll('#achList .ach').length, got: document.querySelectorAll('#achList .ach.got').length, next: document.getElementById('achNext').textContent }));
  check(scr.mode === 'ach' && scr.tiles === 92 && scr.got === n0, `achievement screen: ${scr.tiles} tiles, ${scr.got} earned; ${scr.next}`);
  if (shots) await page.screenshot({ path: `${shots}/achievements.png` });
  if (shots) { await page.evaluate(() => document.querySelector('.achGrid.crown').scrollIntoView()); await page.screenshot({ path: `${shots}/crown-got.png` }); }
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  if (shots) await page.screenshot({ path: `${shots}/achievements-nav.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__G.mode === 'title'), 'back returns to the title');
  check(errors.length === 0, `no page errors (${errors.length})`);
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
