#!/usr/bin/env node
// Smoke test: upgrade gain floaters and the quick upgrade (ADR 0062).
//   Inventory: Upgrade all, the inventory closes -> "+N DPS" etc. rise over the hero and burst, gone after ~2.5 s.
//   Play: U / D-pad up puts the upgrades on without the inventory, floaters at once. No upgrades: a toast, nothing rises.
//   node tools/regress/gains.mjs [shots-dir]   (serves the repo itself; needs playwright)
//   node tools/regress/upgrade-all.mjs   (serves the repo itself; needs playwright)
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
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(async () => {
    const G = window.__G;
    window.__dbg.god();
    if (G.player.path !== 'bow') window.__dbg.run('bow');
    window.__dbg.god();
    for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; }
    (await import('./js/companion.js')).COMPANION.sniff.off = true;
  });

  const shots = process.argv[2];
  const setup = () => page.evaluate(async () => {
    const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    p.bag.length = 0;
    p.eq.main = d.makeWeapon('bow', 1, { roll: 1 }); p.eq.off = d.makeWeapon('quiver', 1, { roll: 1 }); p.eq.armor = d.makeArmor(1, { roll: 1 });
    p.eq.ring1 = d.makeJewel('ring', 1, 'bow'); p.eq.ring1.power = 5; p.eq.ring2 = null; p.eq.amulet = null;
    (await import('./js/entities.js')).computeStats();
    const r1 = d.makeJewel('ring', 8, 'bow'); r1.power = 30;
    p.bag.push(d.makeWeapon('bow', 8, { roll: 1.1 }), d.makeArmor(7, { roll: 1 }), r1);
    inv.onInventoryChanged();
    return inv.upgradeCount();
  });
  const floaters = () => page.evaluate(() => [...document.querySelectorAll('#gains .gain')].map((e) => e.textContent));

  // 1) inventory: Upgrade all closes it (only upgrades in the bag) -> floaters
  check((await setup()) === 3, 'three item upgrades in the bag');
  const lines = await page.evaluate(async () => {
    const g = await import('./js/gains.js'), inv = await import('./js/inventory.js');
    const a = g.gainSnapshot(); return a ? Object.keys(a).length : 0;
  });
  check(lines > 10, 'the live sheet works');
  await page.keyboard.press('KeyI'); await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__G.mode === 'inv'), 'inventory open');
  check(await page.evaluate(() => document.querySelectorAll('#gains .gain').length === 0), 'nothing rises while it is open');
  await page.keyboard.press('KeyU'); await page.waitForTimeout(450);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'Upgrade all closed the inventory');
  const f1 = await floaters();
  console.log('     floaters:', f1.join(' | '));
  check(f1.some((t) => /^\+\d+ DPS$/.test(t)), 'a "+N DPS" floater rises');
  check(f1.some((t) => /Life|Armor/.test(t)), 'the armor shows up too');
  if (shots) await page.screenshot({ path: `${shots}/gains-inventory.png` });
  await page.waitForTimeout(500);
  if (shots) await page.screenshot({ path: `${shots}/gains-inventory-late.png` });
  await page.waitForTimeout(2200);
  check((await floaters()).length === 0, 'all gone after ~2.5 s');

  // 2) quick upgrade in play (U)
  check((await setup()) === 3, 'three item upgrades again');
  // record every floater that appears (SwiftShader frames are slow, a key press can take a while to be seen)
  await page.evaluate(() => { window.__seen = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('gain')) window.__seen.push(n.textContent); })
    .observe(document.getElementById('gains'), { childList: true }); });
  await page.keyboard.press('KeyU'); await page.waitForTimeout(500);
  const q = await page.evaluate(async () => ({ mode: window.__G.mode, n: (await import('./js/inventory.js')).upgradeCount() }));
  check(q.mode === 'play' && q.n === 0, 'quick upgrade put everything on without opening the inventory');
  const f2 = await page.evaluate(() => window.__seen);
  check(f2.some((t) => /DPS/.test(t)), `floaters at once (${f2.length})`);
  if (shots) await page.screenshot({ path: `${shots}/gains-quick.png` });
  await page.waitForTimeout(2700);

  // 2b) HUD: the violet gem "+N" stays right of the gold item "+N" when only the item count changes (Chris' bug)
  check((await setup()) === 3, 'three item upgrades for the HUD check');
  await page.evaluate(async () => {
    const d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = window.__G.player;
    p.bag.push({ ...d.makeGem(3, 2), gem: 'ruby', name: 'ruby', n: 2 }); inv.onInventoryChanged();
  });
  await page.waitForTimeout(400);
  const boxes = () => page.evaluate(() => {
    const r = (id) => { const e = document.getElementById(id); const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: e.textContent }; };
    return { up: r('ringUpN'), gem: r('ringGemN') };
  });
  const b1 = await boxes();
  check(b1.up.t && b1.gem.t && b1.gem.l >= b1.up.r - 1, `gem +N right of item +N (${b1.up.t} | ${b1.gem.t})`);
  // one item upgrade put on by hand: the gold count changes, the gem count doesn't
  await page.evaluate(async () => { const inv = await import('./js/inventory.js'), p = window.__G.player; const r = p.bag.find((x) => x.kind === 'ring');
    p.bag.splice(p.bag.indexOf(r), 1); inv.onInventoryChanged(); });
  await page.waitForTimeout(400);
  const b2 = await boxes();
  check(b2.gem.l >= b2.up.r - 1 && b2.up.t !== b1.up.t, `still side by side after the item count changed (${b2.up.t} | ${b2.gem.t})`);
  await page.keyboard.press('KeyU'); await page.waitForTimeout(600);
  const b3 = await boxes();
  check(!b3.up.t && Math.abs(b3.gem.l - b1.up.l) < 3, `gem +N moves back to the start once the items are on (${b3.gem.t})`);
  await page.waitForTimeout(2500);
  await page.evaluate(async () => { const p = window.__G.player; p.bag = p.bag.filter((x) => x.kind !== 'gem'); (await import('./js/inventory.js')).onInventoryChanged(); });

  // 3) nothing to upgrade: a toast, nothing rises
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  check((await floaters()).length === 0, 'no upgrades: nothing rises');
  check(await page.evaluate(() => /No upgrades|No item upgrades/.test(document.getElementById('toasts').textContent)), 'no upgrades: a toast says so');

  // 4) the opposite direction shows losses in red
  const loss = await page.evaluate(async () => {
    const g = await import('./js/gains.js');
    const a = g.gainSnapshot(), b = { ...a, dps: a.dps - 10, armor: a.armor + 5 };
    return g.gainLines(a, b);
  });
  check(loss.some((l) => !l.good && /−10 DPS/.test(l.text)) && loss[0].good, 'losses in red, after the gains');
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
