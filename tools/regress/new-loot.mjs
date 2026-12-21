#!/usr/bin/env node
// Smoke test: "+N since you last looked" on the Upgrades/Gems tabs and the pouch pages, Gems "n/legendary"
// count, and the legendary sweep on pickup (ADR 0068).   node tools/regress/new-loot.mjs   (needs playwright)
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
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(url + '?nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(async () => {
    const G = window.__G; window.__dbg.god();
    for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; }
    (await import('./js/companion.js')).COMPANION.sniff.off = true;
  });
  const tabs = () => page.evaluate(() => [...document.querySelectorAll('#filters .flt')].map((el) => ({
    label: el.firstChild.textContent, n: el.querySelector('small')?.textContent ?? '',
    badge: [...el.querySelectorAll('.newb b')].map((b) => `${b.className || 'n'}${b.textContent}`).join(' '),
  })));
  const pages = () => page.evaluate(() => [...document.querySelectorAll('.ppage')].map((el) => ({
    page: el.dataset.page, n: el.querySelector('small')?.textContent ?? '',
    badge: [...el.querySelectorAll('.newb b')].map((b) => `${b.className || 'n'}${b.textContent}`).join(' '),
  })));
  const add = (what) => page.evaluate(async (what) => {
    const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    for (const w of what) {
      if (w === 'ruby') { const g = d.makeGem(3, 1); g.gem = 'ruby'; g.name = 'x'; d.bagAdd(p.bag, g, 99); }
      if (w === 'leg') { const g = d.makeLegendaryGem(3, 3); g.gem = 'amethyst'; g.gem2 = 'ruby'; [g.gem, g.gem2] = ['ruby', 'amethyst']; d.bagAdd(p.bag, g, 99); }
      if (w === 'bow') d.bagAdd(p.bag, d.makeWeapon(p.path === 'magic' ? 'wand' : p.path === 'bow' ? 'bow' : 'sword', 9, { roll: 1.2 }), 99);
    }
    inv.onInventoryChanged();
  }, what);
  const click = async (sel) => { await page.click(sel); await page.waitForTimeout(100); };

  // an old save: everything already in the bag counts as seen
  await page.evaluate(async () => { const p = window.__G.player; p.bag = p.bag.filter((it) => it.kind !== 'gem'); p.seen = { legacy: true }; });
  await page.evaluate(async () => (await import('./js/inventory.js')).openInventory());
  let t = await tabs();
  check(t.every((x) => !x.badge), `legacy save: no badges (${JSON.stringify(t)})`);
  await page.evaluate(async () => (await import('./js/inventory.js')).closeInventory());

  await add(['ruby', 'ruby', 'ruby', 'ruby', 'leg', 'leg']);
  await page.waitForTimeout(400);
  const hud = () => page.evaluate(() => document.getElementById('ringGemN')?.textContent ?? '');
  check(await hud() === '◆+4 ★+2', `HUD: violet new gems, gold new legendaries (${await hud()})`);
  await page.evaluate(async () => (await import('./js/inventory.js')).openInventory());
  await click('#filters .flt[data-f="0"]');
  t = await tabs();
  const gems = t.find((x) => x.label === 'Gems'), all = t.find((x) => x.label === 'All');
  check(gems.n === '4/2', `Gems tab count "4/2" (${gems.n})`);
  check(gems.badge === 'n+4 lg+2', `Gems tab badge +4 and legendary +2 (${gems.badge})`);
  check(!all.badge, 'All never gets a badge');
  if (process.env.SHOT_TABS) await page.screenshot({ path: process.env.SHOT_TABS, clip: { x: 0, y: 0, width: 1200, height: 420 } });

  await click('#filters .flt[data-f="2"]');
  await page.evaluate(async () => (await import('./js/ui.js')).updateRing?.());
  t = await tabs(); let pg = await pages();
  check(await page.evaluate(() => window.__G.newGemsN === 0 && window.__G.newLegN === 0), 'HUD gem counts reset once the Gems tab is looked at');
  check(!t.find((x) => x.label === 'Gems').badge, 'Gems tab badge gone once looked at');
  check(pg.find((x) => x.page === 'normal').badge === '' && pg.find((x) => x.page === 'legendary').badge === 'lg+2', `pouch: Gems page seen, Legendary page +2 (${JSON.stringify(pg)})`);
  check(pg.find((x) => x.page === 'normal').n === '4' && pg.find((x) => x.page === 'legendary').n === '2', 'pouch page counts 4 / 2');
  check(await page.evaluate(() => document.querySelectorAll('#gemGrid .cell.fresh').length === 1), 'the new ruby stack is marked fresh');
  if (process.env.SHOT_POUCH) await page.screenshot({ path: process.env.SHOT_POUCH });
  await click('.ppage[data-page="legendary"]');
  pg = await pages();
  check(pg.every((x) => !x.badge), 'Legendary page badge gone once looked at');
  check(await page.evaluate(() => document.querySelectorAll('#gemGrid .cell.pf.fresh').length === 1), 'the new pair is marked fresh on the pyramid');
  // an owned pair's field says what it does, without numbers (Chris, 2026-12-21)
  // (a click on the focused field opens its tiers, so move away first)
  await click('#gemGrid .cell.pf[data-key="gempair:emerald+topaz"]');
  check(await page.evaluate(() => !document.querySelector('#detail .tiertab')), 'a pair never found shows no tier table');
  await click('#gemGrid .cell.pf[data-key="gempair:amethyst+ruby"]'); await page.waitForTimeout(400);
  const eff = await page.evaluate(() => [...document.querySelectorAll('#detail .tiertab th.t')].map((x) => x.textContent).join(','));
  check(eff === 'III', `owned pair: tier table for the tiers seen (${eff})`);
  if (process.env.SHOT_PAIR) await page.screenshot({ path: process.env.SHOT_PAIR });
  // a ruby II seen once and gone again still shows in the Ruby row's table (Chris, 2026-12-21)
  await page.evaluate(async () => { const d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = window.__G.player;
    const g = d.makeGem(3, 2); g.gem = 'ruby'; d.bagAdd(p.bag, g, 99); inv.onInventoryChanged();
    p.bag.splice(p.bag.findIndex((x) => x.kind === 'gem' && x.gem === 'ruby' && !x.gem2 && x.t === 2), 1); inv.onInventoryChanged(); });
  await click('.ppage[data-page="normal"]'); await page.waitForTimeout(300);
  await click('#gemGrid [data-key="gemrow:ruby"]'); await page.waitForTimeout(400);
  const rt = await page.evaluate(() => [...document.querySelectorAll('#detail .tiertab th.t')].map((x) => x.textContent).join(','));
  check(rt === 'I,II', `Ruby row: table for tiers I and II, II no longer owned (${rt})`);
  check(await page.evaluate(() => document.getElementById('inv').classList.contains('lift')), 'the pouch moves up beside the tabs on a wide window');
  await click('#filters .flt[data-f="0"]'); // the inventory opens on the tab it was closed on
  await page.evaluate(async () => (await import('./js/inventory.js')).closeInventory());

  // more loot: an upgrade and one more legendary
  await add(['bow', 'leg']);
  await page.evaluate(async () => (await import('./js/inventory.js')).openInventory());
  t = await tabs();
  check(t.find((x) => x.label === 'Upgrades').badge === 'n+1', `Upgrades +1 (${t.find((x) => x.label === 'Upgrades').badge})`);
  check(t.find((x) => x.label === 'Gems').badge === 'lg+1', `Gems legendary +1 only (${t.find((x) => x.label === 'Gems').badge})`);
  check(await page.evaluate(() => document.getElementById('gemGrid').offsetHeight === 0), 'the pouch is hidden on the All tab after the Legendary page');
  if (process.env.SHOT_INV) await page.screenshot({ path: process.env.SHOT_INV });
  await click('#filters .flt[data-f="1"]');
  t = await tabs();
  check(!t.find((x) => x.label === 'Upgrades').badge, 'Upgrades badge gone once looked at');
  check(await page.evaluate(() => document.querySelectorAll('#bagGrid .cell.fresh').length === 1), 'the new upgrade is marked fresh');
  // the save keeps the snapshots
  const saved = await page.evaluate(async () => (await import('./js/seen.js')).seenForSave(window.__G.player));
  check(Array.isArray(saved.up) && saved.up.length === 1 && saved.gems && saved.legendary, 'snapshots go into the save');
  await page.evaluate(async () => (await import('./js/inventory.js')).closeInventory());

  // a legendary picked up off the floor sweeps across the screen
  await page.evaluate(async () => {
    const G = window.__G, d = await import('./js/data.js'), en = await import('./js/entities.js');
    const g = d.makeLegendaryGem(3, 3);
    en.spawnPickup('item', G.player.pos.x + 0.2, G.player.pos.z, g);
    const pk = G.pickups[G.pickups.length - 1];
    en.collectPickup(pk);
  });
  const fly = await page.evaluate(() => document.querySelector('#legFly .lf')?.textContent ?? '');
  check(/LEGENDARY/.test(fly), `legendary sweep on pickup (${fly})`);
  if (process.env.SHOT) { // hold the banner in the middle for the picture (SwiftShader screenshots are slow)
    await page.waitForTimeout(800);
    await page.evaluate(() => { const el = document.querySelector('#legFly .lf'); if (el) { el.style.animation = 'none'; el.style.transform = 'none'; } });
    await page.screenshot({ path: process.env.SHOT });
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all good');
process.exit(fail ? 1 : 0);
