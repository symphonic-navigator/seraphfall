#!/usr/bin/env node
// Regression: throwaway gems (ADR 0070, Chris 2026-12-21). No lock on the Gems page = no throwaway; once a normal
// colour or cell is locked, every unlocked normal gem is throwaway (it.trash): never an upgrade, pre-marked at the
// Altar of Sacrifice. Legendaries never throwaway, and a legendary lock alone does not switch it on.
//   node tools/regress/throwaway.mjs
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

  const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.down(k); await page.waitForTimeout(80); await page.keyboard.up(k); await page.waitForTimeout(120); } };
  const state = () => page.evaluate(async () => {
    const G = window.__G, inv = await import('./js/inventory.js');
    const ups = inv.bagUpgrades();
    return G.player.bag.filter((it) => it.kind === 'gem').map((it) => ({ k: `${[it.gem, it.gem2].filter(Boolean).sort().join('+')}:${it.t}`, trash: !!it.trash, locked: !!it.locked, up: ups.has(it) }));
  });
  const find = (s, k) => s.find((x) => x.k === k) || {};
  await page.evaluate(async () => {
    const G = window.__G, data = await import('./js/data.js'), inv = await import('./js/inventory.js');
    G.player.gemLocks = [];
    G.player.bag = G.player.bag.filter((it) => it.kind !== 'gem');
    G.player.bag.push({ id: 990001, kind: 'gem', gem: 'ruby', t: 1, il: 5, n: 5, name: 'Chipped Ruby' });
    G.player.bag.push({ id: 990002, kind: 'gem', gem: 'topaz', t: 1, il: 5, n: 1, name: 'Chipped Topaz' });
    G.player.bag.push({ id: 990003, kind: 'gem', gem: 'emerald', t: 2, il: 5, n: 1, name: 'Flawed Emerald' });
    G.player.bag.push(Object.assign(data.makeLegendaryGem(5, 3), { gem: 'amethyst', gem2: 'ruby' }));
    data.mergeGemStacks(G.player.bag);
    inv.onInventoryChanged();
  });
  let s = await state();
  check(s.every((x) => !x.trash), 'no lock: nothing is throwaway');
  check(find(s, 'ruby:1').up, 'no lock: an unsocketed ruby still counts as an upgrade');

  // a legendary lock alone doesn't switch throwaway on
  await page.evaluate(async () => { const P = await import('./js/pouch.js'); P.toggleRowLock('amethyst+ruby'); });
  s = await state();
  check(s.every((x) => !x.trash), 'legendary lock only: nothing is throwaway');

  // lock topaz (whole colour) + emerald II (one cell)
  await page.evaluate(async () => { const P = await import('./js/pouch.js'); P.toggleRowLock('topaz'); P.toggleCellLock('emerald', 2); });
  s = await state();
  check(find(s, 'ruby:1').trash && !find(s, 'ruby:1').up, 'after locking topaz: ruby is throwaway and no upgrade');
  check(!find(s, 'topaz:1').trash && find(s, 'topaz:1').locked, 'locked topaz is not throwaway');
  check(!find(s, 'emerald:2').trash, 'locked emerald II cell is not throwaway');
  check(!find(s, 'amethyst+ruby:3').trash, 'legendary never throwaway');
  const hud = await page.evaluate(async () => (await import('./js/inventory.js')).gemUpgradeCount());
  check(!(await page.evaluate(async () => (await import('./js/inventory.js')).planUpgrades(false).gems.some((g) => g.st.trash))), `gem plan never uses throwaway gems (${hud} gem upgrades)`);

  // inventory DOM: ruby row shows the throwaway mark, topaz the lock
  await press('KeyI'); // inventory (Tab opens the map since ADR 0072)
  await page.waitForFunction(() => window.__G.mode === 'inv');
  await page.evaluate(async () => { (await import('./js/inventory.js')).renderInventory?.(); });
  for (let i = 0; i < 4 && !(await page.evaluate(() => !!document.querySelector('#gemGrid .prow'))); i++) await press('KeyE');
  const dom = await page.evaluate(() => ({
    rubyRow: document.querySelector('[data-key="gemrow:ruby"]')?.className || '',
    topazRow: document.querySelector('[data-key="gemrow:topaz"]')?.className || '',
    ruby1: document.querySelector('[data-key="gem:ruby:1"]')?.className || '',
    emer3: document.querySelector('[data-key="gem:emerald:3"]')?.className || '',
    emer2: document.querySelector('[data-key="gem:emerald:2"]')?.className || '',
    hints: document.querySelector('#invHints')?.textContent || '',
  }));
  check(/trash/.test(dom.rubyRow) && !/trash/.test(dom.topazRow), `pouch rows: ruby 🗑, topaz not (${dom.rubyRow} | ${dom.topazRow})`);
  check(/trash/.test(dom.ruby1) && !/\bup\b/.test(dom.ruby1), `ruby I cell throwaway, no ▲ (${dom.ruby1})`);
  check(/trash/.test(dom.emer3) && !/trash/.test(dom.emer2), 'emerald III throwaway in advance, emerald II (locked) not');
  check(/throwaway/i.test(dom.hints), `hint line says throwaway (${dom.hints.slice(0, 120)})`);
  await page.screenshot({ path: process.env.SHOT || '/tmp/throwaway-pouch.png' });
  await press('Escape');

  // altar: throwaway gems come pre-marked
  const alt = await page.evaluate(async () => {
    const G = window.__G, town = await import('./js/town.js');
    G.mode = 'play'; town.openAltar('sacrifice', 'sacrifice');
    const rows = [...document.querySelectorAll('#altarList .arow')].map((r) => ({ t: r.textContent, m: r.classList.contains('marked') }));
    town.closeAltar();
    return rows;
  });
  const r = (re) => alt.find((x) => re.test(x.t)) || {};
  check(r(/Chipped Ruby/).m, 'altar: ruby pre-marked');
  check(!r(/Chipped Topaz/).m, 'altar: locked topaz not marked');
  check(!r(/Legendary/).m, 'altar: legendary not marked');

  // unlock everything on the Gems page: throwaway off
  await page.evaluate(async () => { const P = await import('./js/pouch.js'); P.toggleRowLock('topaz'); P.toggleCellLock('emerald', 2); });
  s = await state();
  check(s.every((x) => !x.trash), 'all normal locks off: throwaway off again');

  // "mark everything" (Chris 2026-12-23): it takes gear, and of the gems only the throwaway ones. Without a lock on
  // the Gems page no gem may go, not even one that is no upgrade.
  const markAll = (lock) => page.evaluate(async (lock) => {
    const G = window.__G, town = await import('./js/town.js'), P = await import('./js/pouch.js'), inv = await import('./js/inventory.js');
    const kept = G.player.bag;
    // full sockets with stronger gems: none of the bag's gems is an upgrade
    G.player.bag = kept.filter((it) => it.kind === 'gem');
    for (const k of ['main', 'off', 'armor']) { const g = G.player.eq[k]?.gems; if (g) for (let i = 0; i < g.length; i++) g[i] = { kind: 'gem', gem: k === 'armor' ? 'topaz' : 'ruby', t: 6, name: 'x' }; }
    G.player.bag.push({ id: 990010, kind: 'amulet', school: 'magic', power: 1, il: 1, name: 'Junk Amulet', gems: [] });
    if (lock === 'unlock') P.toggleCellLock('topaz', 1); else if (lock) P.toggleRowLock('topaz');
    inv.onInventoryChanged();
    G.mode = 'play'; town.openAltar('sacrifice', 'sacrifice');
    document.querySelector('#altarList .arow').click();
    const rows = [...document.querySelectorAll('#altarList .arow')].map((r) => ({ t: r.textContent, m: r.classList.contains('marked') }));
    const label = rows[0].t;
    if (lock === 'unlock') { // take the only lock off again right at the altar: its throwaway marks go with it
      const i = rows.findIndex((r) => /Chipped Topaz/.test(r.t));
      while (![...document.querySelectorAll('#altarList .arow')][i].classList.contains('sel')) {
        const { In } = await import('./js/input.js'); In.nav.down = true; town.handleAltarInput(); In.nav.down = false;
      }
      [...document.querySelectorAll('#altarHints span')].find((h) => /Unlock/.test(h.textContent)).click();
    }
    [...document.querySelectorAll('#altarHints span')].find((h) => /Sacrifice/.test(h.textContent)).click();
    const left = G.player.bag.map((it) => it.name);
    town.closeAltar();
    if (lock && lock !== 'unlock') P.toggleRowLock('topaz');
    G.player.bag = kept; inv.onInventoryChanged();
    return { left, label };
  }, lock);
  const has = (o, re) => o.left.some((n) => re.test(n));
  let m = await markAll(false);
  check(!has(m, /Junk/), 'mark everything, no lock: junk gear goes');
  check(has(m, /Chipped Ruby/) && has(m, /Chipped Topaz/) && has(m, /Flawed Emerald/) && has(m, /Legendary/), `mark everything, no lock: every gem stays (${m.left.join(', ')})`);
  check(!/gem/i.test(m.label), `row text without a lock: ${m.label}`);
  m = await markAll('unlock');
  check(has(m, /Chipped Ruby/) && has(m, /Flawed Emerald/), `last lock taken off at the altar: no gem goes (${m.left.join(', ')})`);
  m = await markAll(true);
  check(!has(m, /Chipped Ruby/) && !has(m, /Flawed Emerald/) && has(m, /Chipped Topaz/) && has(m, /Legendary/), `mark everything, topaz locked: throwaway gems go, topaz and legendary stay (${m.left.join(', ')})`);
  check(/throwaway/i.test(m.label), `row text with a lock: ${m.label}`);
  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
