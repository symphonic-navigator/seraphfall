#!/usr/bin/env node
// Regress: Upgrade all / quick upgrade and the fixed gear sets of the Unique bosses (ADR 0088, js/refset.js).
// Chris, 2026-12-22: with the good set on, D-pad up could be pressed for ever. Every press put a better find on, the
// set put its own piece back a frame later, and in between the gems had moved into the find.
//   1) set on: quick upgrade, Upgrade all, a press on a find and socketing change nothing, gems included
//   2) set off: the hero's gear and the find come back without a gem of the set, one press puts the find on, a second finds nothing
//   3) normal gear, 400 random bags: a second press never finds anything, and no gem appears or disappears
//   4) a reload keeps gear, gems and bag
//   node tools/regress/refset-upgrade.mjs   (serves the repo itself, ROOT=<dir> for another copy; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&mods=off`);
  const play = async () => {
    await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
    for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
    await page.evaluate(() => { window.__dbg.god(); for (const e of window.__G.enemies) { e.active = false; e.pos.x += 200; } });
  };
  await play();
  await page.evaluate(() => { if (window.__G.player.path !== 'bow') window.__dbg.run('bow'); window.__dbg.goto(2); });
  await page.waitForFunction(() => window.__G.level === 2 && window.__G.mode === 'play', null, { timeout: 60000 });
  await page.evaluate(() => { window.__dbg.god(); for (const e of window.__G.enemies) { e.active = false; e.pos.x += 200; } });
  const look = () => page.evaluate(() => { const p = window.__G.player, g = (it) => (it?.gems || []).map((x) => x && x.id); return { mode: window.__G.mode, upN: window.__G.upgradesN,
    eq: Object.fromEntries(Object.entries(p.eq).map(([k, it]) => [k, it && [it.name, g(it)]])), bag: p.bag.map((it) => [it.name, it.n || 1, g(it)]) }; });
  const press = async (key) => { await page.keyboard.press(key); await page.waitForTimeout(700); };

  // 1) the set on, a better bow and armor in the bag
  const before = await page.evaluate(async () => {
    const d = await import('./js/data.js'), inv = await import('./js/inventory.js'), r = await import('./js/refset.js'), p = window.__G.player;
    const before = Object.values(p.eq).map((it) => it && it.name);
    r.wearRef('good');
    p.bag.push(Object.assign(d.makeWeapon('bow', 3, { roll: 1.1 }), { name: 'FIND bow' }), Object.assign(d.makeArmor(3, { roll: 1.1 }), { name: 'FIND armor' }), { ...d.makeGem(3, 3), gem: 'ruby', name: 'FIND ruby' });
    inv.onInventoryChanged(); return before;
  });
  await page.waitForTimeout(500);
  const s0 = await look(), same = (s) => JSON.stringify([s.eq, s.bag]) === JSON.stringify([s0.eq, s0.bag]);
  check(Object.values(s0.eq).every((x) => /^Good /.test(x[0])), 'the good set is on');
  for (let i = 1; i <= 3; i++) { await press('KeyU'); const s = await look(); check(same(s), `set on, quick upgrade ${i}: nothing moves (bow gems ${s.eq.main[1]}, find ${s.bag.find((b) => b[0] === 'FIND bow')?.[2]})`); }
  check(s0.upN === 0, `set on: no "+N" that a press could not redeem (${s0.upN})`);
  await press('KeyI'); await press('KeyU');
  check(same(await look()), 'set on, Upgrade all in the inventory: nothing moves');
  if ((await look()).mode !== 'inv') await press('KeyI');
  const click = async (sel) => { for (let i = 0; i < 2; i++) { await page.evaluate((s) => { const el = typeof s === 'string' ? document.querySelector(s) : null; el?.click(); }, sel); await page.waitForTimeout(250); } };
  const findId = await page.evaluate(() => window.__G.player.bag.find((it) => it.name === 'FIND bow')?.id);
  await click(`#inv [data-key="bag:${findId}"]`); await press('KeyI'); if ((await look()).mode === 'inv') await press('KeyI');
  check(same(await look()), 'set on, a press on the find: nothing moves');
  await press('KeyI'); await page.evaluate(() => document.querySelector('.flt[data-f="2"]').click()); await page.waitForTimeout(250);
  await click('#inv [data-key="gem:ruby:3"]'); await press('Enter'); await press('KeyI'); if ((await look()).mode === 'inv') await press('KeyI');
  check(same(await look()), 'set on, a gem of the hero is not used up in the set');

  // 2) the set off
  await page.evaluate(async () => { (await import('./js/refset.js')).dropRef(); (await import('./js/inventory.js')).onInventoryChanged(); });
  await page.waitForTimeout(500);
  const s1 = await look();
  check(JSON.stringify(Object.values(s1.eq).map((x) => x && x[0])) === JSON.stringify(before), 'set off: the own gear is back');
  check(s1.bag.filter((b) => /^FIND (bow|armor)/.test(b[0])).every((b) => b[2].every((g) => !g)), 'set off: no gem of the set is left in the finds');
  await press('KeyU'); const s2 = await look();
  check(s2.eq.main[0] === 'FIND bow' && s2.eq.armor[0] === 'FIND armor', 'set off: one press puts the finds on');
  await press('KeyU');
  check(JSON.stringify((await look()).eq) === JSON.stringify(s2.eq), 'a second press finds nothing');

  // 3) normal gear, random bags
  const fz = await page.evaluate(async () => {
    const d = await import('./js/data.js'), inv = await import('./js/inventory.js'), { computeStats } = await import('./js/entities.js'), p = window.__G.player;
    const keep = { eq: { ...p.eq }, bag: [...p.bag] }, R = Math.random, il = () => 1 + Math.floor(R() * 8), t = () => 1 + Math.floor(R() * 4), school = () => ['bow', 'bow', 'bow', 'sword'][Math.floor(R() * 4)];
    const piece = () => { const k = Math.floor(R() * 6), it = k < 2 ? d.makeWeapon(k ? 'crossbow' : 'bow', il()) : k === 2 ? d.makeWeapon('quiver', il()) : k === 3 ? d.makeArmor(il()) : d.makeJewel(k === 4 ? 'ring' : 'amulet', il(), school()); it.gems = (it.gems || [null]).map(() => (R() < 0.5 ? d.makeGem(3, t()) : null)); return it; };
    const gems = () => [...Object.values(p.eq), ...p.bag].flatMap((it) => it?.gems || []).filter(Boolean).map((g) => g.id).sort((a, b) => a - b).join();
    let ex, again = 0, lost = 0, presses = 0;
    for (let n = 0; n < 400; n++) {
      p.eq.main = d.makeWeapon('bow', il()); p.eq.off = d.makeWeapon('quiver', il()); p.eq.armor = d.makeArmor(il());
      for (const k of ['ring1', 'ring2', 'amulet']) p.eq[k] = R() < 0.3 ? null : d.makeJewel(k === 'amulet' ? 'amulet' : 'ring', il(), school());
      p.bag.length = 0; for (let i = 0; i < 10; i++) p.bag.push(piece());
      computeStats(); const g = gems();
      if (inv.quickUpgrade()) presses++;
      if (inv.upgradeCount() || inv.quickUpgrade()) { again++; ex ??= JSON.stringify([Object.entries(p.eq).map(([k, i]) => i && [k, i.name, i.dmg || i.power || i.armor, i.school]), inv.planUpgrades().gear.map((x) => [x.slot, x.it.name, x.it.dmg || x.it.power, x.it.school])]); }
      if (gems() !== g) lost++;
    }
    Object.assign(p.eq, keep.eq); p.bag.splice(0, p.bag.length, ...keep.bag); computeStats(); inv.onInventoryChanged();
    return { presses, again, lost, ex };
  });
  check(fz.presses > 300 && !fz.again && !fz.lost, `400 random bags without a set: one press is enough and every gem stays (${JSON.stringify(fz)})`);

  // 4) reload
  const r0 = await look(); await page.reload(); await play(); const r1 = await look();
  const plain = (s) => JSON.stringify([s.eq, s.bag].map((o) => (Array.isArray(o) ? o.map((b) => [b[0], b[1], b[2].map(Boolean)]) : Object.values(o).map((x) => x && [x[0], x[1].map(Boolean)]))));
  check(plain(r0) === plain(r1), 'a reload keeps gear, gems and bag');
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
