#!/usr/bin/env node
// Regression: the gem pouch keeps a fixed layout (ADR 0050, Chris 2026-12-20). Normal page = 5 colours x tiers
// I-VI with tiers out of reach greyed, Legendary page = all 10 pairings; D-pad/arrows left-right flip pages,
// A/D move; getting or losing a legendary never moves a row.
//   node tools/regress/gem-pouch.mjs          (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?nosave');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  // press Enter until the run starts (a fixed two presses raced the title screen on a busy machine)
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }


  // hold each key for a few frames: menu movement reads held keys, so an instant press can fall between two frames
  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.down(k); await page.waitForTimeout(80); await page.keyboard.up(k); await page.waitForTimeout(120); } };
  const grid = () => page.evaluate(() => {
    const el = document.querySelector('#gemGrid');
    return {
      rows: [...el.querySelectorAll('.prow')].map((r) => r.dataset.key.slice(7)),
      cells: el.querySelectorAll('.cell').length,
      na: [...el.querySelectorAll('.cell.na')].map((c) => c.dataset.key),
      page: document.querySelector('.ppage.on')?.dataset.page,
      focus: document.querySelector('#gemGrid .focus')?.dataset.key,
    };
  });
  const pyr = () => page.evaluate(() => {
    const el = document.querySelector('#gemGrid');
    return {
      fields: [...el.querySelectorAll('[data-key^="gempair:"]')].map((c) => c.dataset.key),
      strip: [...el.querySelectorAll('.pst [data-key^="gem:"]')].map((c) => c.dataset.key),
      owned: [...el.querySelectorAll('.pst [data-key^="gem:"]:not(.none)')].map((c) => c.dataset.key),
      names: [...el.querySelectorAll('.pyh:not(.row)')].map((c) => c.textContent),
      rowNames: [...el.querySelectorAll('.pyh.row')].map((c) => c.textContent),
      page: document.querySelector('.ppage.on')?.dataset.page,
      focus: document.querySelector('#gemGrid .focus')?.dataset.key,
    };
  });
  const setup = (diff, legs) => page.evaluate(async ([diff, legs]) => {
    const G = window.__G, data = await import('./js/data.js'), inv = await import('./js/inventory.js');
    window.__dbg.diff(diff);
    G.player.bag = G.player.bag.filter((it) => it.kind !== 'gem');
    G.player.bag.push({ id: 990001, kind: 'gem', gem: 'ruby', t: 2, il: 5, n: 2, name: 'Flawless Ruby' });
    for (const [a, b, t] of legs) G.player.bag.push(Object.assign(data.makeLegendaryGem(5, t), { gem: a, gem2: b }));
    data.mergeGemStacks(G.player.bag); // as a save load does: pair order and the III floor (ADR 0050)
    inv.onInventoryChanged();
  }, [diff, legs]);

  await setup(0, []);
  await press('KeyI'); // inventory (Tab opens the map since ADR 0072)
  await page.waitForFunction(() => window.__G.mode === 'inv');
  await press('KeyE', 2); // -> Gems tab
  let g = await grid();
  check(g.page === 'normal' && g.rows.length === 5, `normal page has 5 colour rows (${g.page}, ${g.rows.length})`);
  check(g.cells === 30, `normal page has 5 x 6 cells (${g.cells})`);
  check(g.na.length === 10 && g.na.every((k) => /:[56]$/.test(k)), `Normal: tiers V and VI greyed (${g.na.length})`);
  const f0 = g.focus;
  await press('KeyD');
  g = await grid();
  check(g.page === 'normal' && g.focus !== f0, `A/D move inside the grid, no flip (${f0} -> ${g.focus})`);
  await press('ArrowRight');
  let py = await pyr();
  check(py.page === 'legendary' && py.fields.length === 10 && new Set(py.fields).size === 10, `arrow right flips to the pyramid with 10 pairs (${py.page}, ${py.fields.length})`);
  check(py.strip.length === 4 && py.strip.every((k) => /:[3-6]$/.test(k)), `tier strip shows III-VI only (${py.strip.join(',')})`);
  check(py.focus?.startsWith('gempair:'), `focus starts on a pyramid field (${py.focus})`);
  check(py.names[0] === 'Emerald' && py.rowNames[0] === 'Ruby' && py.names.at(-1) === 'Sapphire', `colour order red, green, yellow, violet, blue (${py.rowNames.join(',')} / ${py.names.join(',')})`);
  const before = py.fields.join();
  await setup(0, [['sapphire', 'ruby', 2]]);
  py = await pyr();
  check(py.fields.join() === before, 'getting a legendary does not move the pyramid');
  const named = await page.evaluate(() => window.__G.player.bag.find((it) => it.gem2)?.name);
  check(/Perfect Ruby-Sapphire/.test(named || ''), `old save: pair reordered and lifted to III (${named})`);
  await page.evaluate(() => { const el = document.querySelector('[data-key="gempair:ruby+sapphire"]'); el.click(); });
  await page.waitForTimeout(150);
  py = await pyr();
  check(py.strip.includes('gem:ruby+sapphire:3') && py.owned.includes('gem:ruby+sapphire:3'), `selecting the field shows its tiers (${py.owned.join(',')})`);
  await page.screenshot({ path: process.env.SHOT || '/tmp/pyramid.png' });
  // direct pick (ADR 0091)
  const click = async (k) => { await page.evaluate((k) => document.querySelector(`#gemGrid [data-key="${k}"]`).click(), k); await page.waitForTimeout(150); };
  const st = () => page.evaluate(() => ({ focus: document.querySelector('#inv .focus')?.dataset.key, targets: document.querySelectorAll('#inv .sock.target').length, legs: window.__G.player.bag.filter((it) => it.gem2).reduce((a, it) => a + (it.n || 1), 0), hint: document.querySelector('#invHints').textContent }));
  await setup(0, [['ruby', 'emerald', 3]]);
  await click('gempair:emerald+ruby');
  let s = await st();
  check(/Socket…/.test(s.hint), `a pair with one tier offers Socket directly (${s.hint.trim().slice(0, 40)})`);
  await press('Enter');
  s = await st();
  check(s.targets > 0 && s.focus?.startsWith('sock:'), `confirm on the pair goes straight to the sockets (${s.focus})`);
  await press('Escape');
  s = await st();
  check(s.targets === 0 && s.focus === 'gempair:emerald+ruby', `cancel returns to the pair (${s.focus})`);
  for (let i = 0; i < 8 && !(await st()).focus.startsWith('gem:'); i++) await press('KeyD');
  s = await st();
  check(s.focus === 'gem:emerald+ruby:3', `walking right over empty pairs reaches the pair's own gem (${s.focus})`);
  await press('KeyA');
  s = await st();
  check(s.focus === 'gempair:emerald+ruby', `walking back lands on the pair (${s.focus})`);
  await press('Enter', 2);
  s = await st();
  check(s.legs === 0 && s.focus === 'gempair:emerald+ruby', `two presses socket it, the cursor stays on the pair (${s.legs} left, ${s.focus})`);
  await setup(0, [['ruby', 'emerald', 3], ['ruby', 'emerald', 4]]);
  await press('Enter');
  s = await st();
  check(s.focus === 'gem:emerald+ruby:4' && s.targets === 0, `several tiers: confirm enters the strip on the strongest (${s.focus})`);
  await click('gempair:amethyst+topaz');
  check((await pyr()).strip[0] === 'gem:amethyst+topaz:3', 'a click on an empty pair shows its strip');
  await setup(0, []);
  py = await pyr();
  check(py.fields.join() === before && py.page === 'legendary', 'losing it does not remove its field');
  const leg = await page.evaluate(async () => { const d = await import('./js/data.js'); return [1, 2, 3].map(() => d.legendaryTierFor(1)); });
  check(leg.every((t) => t >= 3), `legendaries come at III or higher on Normal depth 1 (${leg})`);
  await press('ArrowLeft');
  g = await grid();
  check(g.page === 'normal', 'arrow left flips back');
  await setup(1, []);
  g = await grid();
  check(g.na.length === 5 && g.na.every((k) => /:6$/.test(k)), `Nightmare: only VI greyed (${g.na.length})`);
  await setup(2, []);
  g = await grid();
  check(g.na.length === 0, `Judgement: nothing greyed (${g.na.length})`);
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n').slice(0, 3).join(' | ')); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok');
process.exit(fail ? 1 : 0);
