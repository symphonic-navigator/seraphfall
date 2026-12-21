#!/usr/bin/env node
// Smoke test: "Upgrade all" (ADR 0061). Chris' examples, Hunter:
//   upgrades + non-upgrades: LT puts on the best set (gear, rings, gems; locked items stay), the inventory stays
//   open; RT then sends the rest to town and closes it.  Only upgrades: LT closes.  Only non-upgrades: RT closes.
//   Upgrades left after RT: it stays open.  HUD "+N" next to the bag arc and the glowing Upgrades pill.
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
  await page.waitForFunction(() => window.__dbg.pet(), null, { timeout: 120000 }).catch(() => {});
  check(await page.evaluate(() => window.__G.player.path === 'bow'), 'a Hunter run');

  // fresh bag; il 1 gear on, one ring worn
  const setup = async (what) => page.evaluate(async (what) => {
    const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    p.bag.length = 0;
    p.eq.main = d.makeWeapon('bow', 1, { roll: 1 }); p.eq.off = d.makeWeapon('quiver', 1, { roll: 1 }); p.eq.armor = d.makeArmor(1, { roll: 1 });
    p.eq.ring1 = d.makeJewel('ring', 1, 'bow'); p.eq.ring1.power = 5; p.eq.ring2 = null; p.eq.amulet = null;
    const W = window.__W = {};
    if (what.includes('up')) {
      W.bow = d.makeWeapon('bow', 8, { roll: 1.1 });
      W.xbow = d.makeWeapon('crossbow', 5, { roll: 1 });                 // an upgrade too, but not the best for the hand
      W.armor = d.makeArmor(7, { roll: 1 });
      W.lockedArmor = d.makeArmor(9, { roll: 1.1 }); W.lockedArmor.locked = true; // better, but locked: stays
      W.r1 = d.makeJewel('ring', 8, 'bow'); W.r1.power = 30;
      W.r2 = d.makeJewel('ring', 7, 'bow'); W.r2.power = 25;
      W.r3 = d.makeJewel('ring', 2, 'bow'); W.r3.power = 4;               // weaker than what is worn: stays
      W.gems = { ...d.makeGem(3, 2), gem: 'ruby', name: 'ruby', n: 3 };   // fills the bow, the quiver (2), no armor use? planner decides
      p.bag.push(W.bow, W.armor, W.lockedArmor, W.r1, W.r2, W.gems);
    }
    if (what.includes('extra')) p.bag.push(W.xbow, W.r3); // look like upgrades, but aren't the best pick
    if (what.includes('junk')) { W.junk = [d.makeWeapon('wand', 2), d.makeWeapon('axe', 2)]; p.bag.push(...W.junk); }
    inv.onInventoryChanged();
    return { n: inv.upgradeCount(), gn: inv.gemUpgradeCount(), plan: inv.planUpgrades() };
  }, what);
  const state = () => page.evaluate(() => ({ mode: window.__G.mode, upN: window.__G.upgradesN, gemN: window.__G.newGemsN,
    ring: document.getElementById('ringUpN')?.textContent, gemRing: document.getElementById('ringGemN')?.textContent,
    glow: !!document.querySelector('.flt.glow[data-f="1"]'), gemGlow: !!document.querySelector('.flt.glow[data-f="2"]'),
    hint: document.getElementById('invHints')?.textContent || '' }));
  const openInv = async () => { await page.keyboard.press('KeyI'); await page.waitForTimeout(500); };

  // 1) upgrades + non-upgrades
  const s1 = await setup(['up', 'junk', 'extra']);
  const st1 = await state();
  console.log(`     plan: ${s1.plan.gear.length} gear, ${s1.plan.gems.length} gems`);
  check(s1.n === 4 && st1.upN === 4 && st1.ring === '+4 U', `HUD shows +4 item upgrades and the quick key next to the bag arc (${st1.ring})`);
  check(s1.gn >= 1 && /^◆\+\d+/.test(st1.gemRing ?? ''), `HUD shows the new gems on their own (ADR 0068: new since the Gems tab, ${st1.gemRing})`);
  await openInv();
  const st1b = await state();
  check(st1b.mode === 'inv' && st1b.glow && st1b.gemGlow, 'the Upgrades and the Gems pills glow');
  check(/Upgrade all/.test(st1b.hint), `hint row offers Upgrade all (${st1b.hint})`);
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  const r1 = await page.evaluate(async () => {
    const G = window.__G, W = window.__W, e = G.player.eq, inv = await import('./js/inventory.js');
    const gems = ['main', 'off', 'armor'].flatMap((k) => e[k].gems).filter((g) => g && g.gem === 'ruby').length;
    return { mode: G.mode, bow: e.main === W.bow, armor: e.armor === W.armor, locked: G.player.bag.includes(W.lockedArmor),
      rings: [e.ring1, e.ring2].includes(W.r1) && [e.ring1, e.ring2].includes(W.r2), r3: G.player.bag.includes(W.r3), gems,
      left: inv.upgradeCount(), upN: G.upgradesN, glow: !!document.querySelector('.flt.glow[data-f="1"]'),
      gemLeft: inv.gemUpgradeCount(), gemGlow: !!document.querySelector('.flt.glow[data-f="2"]') };
  });
  check(r1.bow && r1.armor, 'LT: best bow and armor on');
  check(r1.locked, 'LT: the locked armor stays in the bag');
  check(r1.rings && r1.r3, 'LT: the two best rings on, the weak one left');
  check(r1.gems === 0 && r1.gemLeft > 0 && r1.gemGlow, `LT leaves the gems alone, they still count (${r1.gemLeft}) and the Gems pill glows`);
  check(r1.left === 0 && r1.upN === 0 && !r1.glow, 'LT: no item upgrade left, +N and Upgrades glow gone');
  check(r1.mode === 'inv', 'LT with non-upgrades left: the inventory stays open');
  await page.keyboard.press('KeyG'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'then RT sends the rest and closes');
  // 1b) the pet is in town now (Chris' playtest): upgrades + junk, LT still keeps the inventory open
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => window.__dbg.pet()?.state === 'away'), 'the pet is away');
  await setup(['up', 'junk']); await openInv();
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'inv'), 'pet away: LT with junk left keeps the inventory open');
  await page.keyboard.press('KeyI'); await page.waitForTimeout(400);
  await page.evaluate(() => window.__dbg.petHurry(0.1)); await page.waitForTimeout(2500);
  await page.waitForFunction(() => window.__dbg.pet()?.state !== 'away', null, { timeout: 60000 }).catch(() => {});

  // 2) only upgrades: LT closes
  await setup(['up']); await openInv();
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'only upgrades: LT closes the inventory');

  // 3) upgrades + non-upgrades, RT first: stays open (upgrades left), then LT closes (nothing left)
  await page.waitForFunction(() => window.__dbg.pet()?.state !== 'away', null, { timeout: 60000 }).catch(() => {});
  await setup(['up', 'junk']); await openInv();
  await page.keyboard.press('KeyG'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'inv'), 'RT with upgrades left: the inventory stays open');
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'then LT puts them on and closes');
  await page.evaluate(() => window.__dbg.petHurry(0.1)); await page.waitForTimeout(2500);
  await page.waitForFunction(() => window.__dbg.pet()?.state !== 'away', null, { timeout: 60000 }).catch(() => {});

  // 3b) locked upgrades don't count anywhere (Chris): a locked better armor and a locked gem stack
  const lk = await page.evaluate(async () => {
    const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    p.bag.length = 0;
    const a = d.makeArmor(9, { roll: 1.1 }); a.locked = true;
    const g = { ...d.makeGem(3, 3), gem: 'ruby', name: 'ruby', locked: true };
    p.bag.push(a, g); inv.onInventoryChanged();
    return { n: inv.upgradeCount(), gn: inv.gemUpgradeCount(), ring: document.getElementById('ringUpN').textContent + document.getElementById('ringGemN').textContent };
  });
  await page.waitForTimeout(300);
  check(lk.n === 0 && lk.gn === 0, `locked upgrades are not counted (${lk.n}/${lk.gn})`);

  // 4) only non-upgrades: RT closes; nothing at all: LT closes too
  await setup(['junk']); await openInv();
  check((await state()).glow === false && (await state()).upN === 0, 'no upgrades: no glow, no +N');
  await page.keyboard.press('KeyG'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'only non-upgrades: RT closes');
  await setup([]); await openInv();
  await page.keyboard.press('KeyU'); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'nothing to do: LT closes');
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
