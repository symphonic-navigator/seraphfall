#!/usr/bin/env node
// Regression: the findings of the first Judgement run (ADR 0150). Part 1: the Judgement pill holds its word, no skills in
// town, the pet is home when the hero comes to town, "throw away all gems". Part 2: the Archon's spoils come to the hero.
//   node tools/regress/judgement-findings.mjs [shot_dir] [part]     (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2] || '', part = +(process.argv[3] || 0);
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
const hold = async (k, ms = 250) => { await page.keyboard.down(k); await page.waitForTimeout(ms); await page.keyboard.up(k); await page.waitForTimeout(150); };
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&nosave&wisp=off&opening=off`);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => { window.__dbg.run('bow'); document.getElementById('title').classList.remove('show'); });
  await until(() => window.__G.mode === 'play' && window.__dbg.pet());
  if (!part || part === 1) {
    await page.evaluate(() => window.__dbg.diff(2));
    const pill = await page.evaluate(() => { const b = document.getElementById('diffBadge'); return [b.textContent, b.clientWidth, b.scrollWidth]; });
    check(pill[0] === 'Judgement' && pill[2] <= pill[1], `the pill holds its word ${JSON.stringify(pill)}`); await shot('pill');

    // the pet is away and the hero goes to town
    await page.evaluate(async () => { for (const e of window.__G.enemies) { e.active = false; e.pos.x += 300; } const C = await import('./js/companion.js'), D = await import('./js/data.js'); C.giveToPet([D.makeWeapon('wand', 1)]); });
    await until(() => window.__dbg.pet().state === 'away');
    await page.evaluate(() => window.__dbg.town());
    await until(() => window.__G.map.isTown && window.__G.mode === 'play' && window.__dbg.pet().state !== 'away');
    const near = await page.evaluate(() => { const p = window.__G.player.pos, q = window.__dbg.pet(); return { q, p: [p.x, p.z] }; });
    check(near.q.visible !== false, `the pet is home in town (${JSON.stringify(near.q)})`);

    // skills
    const st = () => page.evaluate(() => { const G = window.__G, p = G.player; return { shots: G.projs.length, traps: (G.traps || []).length, mana: p.mana, hp: p.hp, dodge: p.dodgeCd > 0 || p.dodgeT > 0, bow: p.bowCd > 0, multi: p.multiCd > 0, trap: p.trapCd > 0, heal: p.healCd > 0 }; });
    await page.evaluate(() => { const p = window.__G.player; p.stats.regen = 0; p.hp = 20; p.mana = p.stats.maxMana; p.bowCd = p.multiCd = p.trapCd = p.healCd = p.dodgeCd = 0; });
    const x0 = await page.evaluate(() => window.__G.player.pos.x);
    for (const k of ['KeyJ', 'KeyK', 'KeyL', 'KeyQ', 'Space']) await hold(k);
    const t = await st();
    check(!t.shots && !t.bow && !t.multi && !t.trap && !t.heal && !t.dodge && t.hp <= 20, `no skill works in town (${JSON.stringify(t)})`);
    const slots = await page.evaluate(() => ['skSword', 'skBow', 'skSpell', 'skHeal', 'skDodge'].map((i) => document.getElementById(i).classList.contains('blocked')));
    check(slots.every(Boolean), 'their slots are greyed'); await shot('town');
    await hold('KeyD', 700); check(await page.evaluate((x) => Math.abs(window.__G.player.pos.x - x) > 0.3, x0), 'the hero still walks');

    // throw away all gems
    const gems = (fill) => page.evaluate(async (fill) => {
      const G = window.__G, D = await import('./js/data.js'), I = await import('./js/inventory.js'), P = await import('./js/pouch.js'), p = G.player;
      if (fill === 'low') { p.gemLocks = []; for (const k of ['main', 'off', 'armor']) p.eq[k].gems = p.eq[k].gems.map(() => D.makeGem(1, 6)); p.eq.armor.gems[0] = D.makeGem(1, 5); p.bag.length = 0; p.bag.push(...['ruby', 'topaz'].map((gem, i) => ({ id: 99100 + i, kind: 'gem', gem, t: 2, il: 5, n: 2, name: gem })), Object.assign(D.makeLegendaryGem(5, 3), { gem: 'amethyst', gem2: 'ruby' })); }
      if (fill === 'done') p.eq.armor.gems[0] = Object.assign(D.makeLegendaryGem(5, 3), { gem: 'amethyst', gem2: 'ruby' });
      if (fill === 'open') p.eq.armor.gems[0] = null;
      I.onInventoryChanged(); if (G.mode === 'inv') I.renderInventory();
      return { done: P.socketsDone(), set: P.allTrashSet(), trash: p.bag.filter((b) => b.trash).length, leg: p.bag.some((b) => b.gem2 && b.trash) };
    }, fill);
    const low = await gems('low'); check(!low.done && !low.trash, `one tier V gem: not yet (${JSON.stringify(low)})`);
    await hold('KeyI', 90); await until(() => window.__G.mode === 'inv');
    await page.evaluate(() => [...document.querySelectorAll('.flt')].at(-1).click());
    const click = async () => { await page.evaluate(() => { const el = () => document.querySelector('[data-key="gemall"]'); if (!el().classList.contains('focus')) el().click(); el().click(); }); };
    check(await page.evaluate(() => document.querySelector('[data-key="gemall"]').classList.contains('na')), 'the field is there, greyed'); await click();
    check(!(await gems()).set, 'and cannot be switched on'); await shot('gems-greyed');
    const done = await gems('done'); check(done.done && !done.trash && await page.evaluate(() => !document.querySelector('[data-key="gemall"]').classList.contains('na')), 'every socket done: it opens, nothing is thrown away unasked');
    await click(); const on = await gems(); check(on.set && on.trash === 2 && !on.leg, `on: the normal gems go, the legendary stays (${JSON.stringify(on)})`); await shot('gems-on');
    check(await page.evaluate(() => { const d = document.getElementById('detail'); return d.scrollHeight <= d.clientHeight + 1; }), 'its text fits');
    for (const ui of [0.8, 1.3]) { const o = await page.evaluate(async (ui) => { const V = await import('./js/view.js'); for (let i = 0; i < 20 && Math.abs(V.uiScale() - ui) > 0.01; i++) V.stepUiScale(V.uiScale() < ui ? 1 : -1); (await import('./js/inventory.js')).renderInventory(); const g = document.querySelector('.gall'), c = document.querySelector('#inv .bagcol').getBoundingClientRect(), b = g.getBoundingClientRect(); return [b.right <= c.right + 1, g.scrollWidth <= g.clientWidth, g.scrollHeight <= g.clientHeight, [...document.querySelectorAll('#gemGrid .prow')].every((r) => { const q = r.getBoundingClientRect(), n = r.nextElementSibling.getBoundingClientRect(); return q.right <= n.left + 1 && Math.abs(q.top + q.bottom - n.top - n.bottom) < 6; }), Math.round(b.width)]; }, ui); check(o.slice(0, 4).every(Boolean), `the field fits at ${ui} (${o})`); await shot(`gems-${ui}`); }
    await page.evaluate(async () => { const V = await import('./js/view.js'); for (let i = 0; i < 20 && Math.abs(V.uiScale() - 1) > 0.01; i++) V.stepUiScale(V.uiScale() < 1 ? 1 : -1); });
    // reached with the cursor alone: down from the last colour
    await page.evaluate(() => document.querySelector('[data-key="gem:sapphire:3"]').click()); await hold('ArrowDown', 90);
    check(await page.evaluate(() => document.querySelector('[data-key="gemall"]').classList.contains('focus')), 'down from the last colour leads there');
    const open = await gems('open'); check(open.set && !open.trash, 'a socket without a gem: the gems stay'); const again = await gems('done'); check(again.trash === 2, 'and go again once it is filled');
    await click(); check((await gems()).trash === 0, 'off: the gems stay');
    await click(); await hold('Escape', 90); await until(() => window.__G.mode === 'play');
    const altar = await page.evaluate(async () => { const T = await import('./js/town.js'); T.openAltar('sacrifice'); const n = document.querySelectorAll('#altarList .arow.marked').length; T.closeAltar(); return n; });
    check(altar === 2, `the altar marks them (${altar})`);
  }
  if (!part || part === 2) {
    // a full bag of junk, one locked piece, two more items on the floor beside him
    await page.evaluate(() => { window.__dbg.diff(0); window.__dbg.arena(); window.__dbg.thorough(); window.__G.player.iframes = 1e9; });
    await until(() => window.__G.boss?.active);
    await page.evaluate(async () => {
      const D = await import('./js/data.js'), E = await import('./js/entities.js'), G = window.__G, p = G.player, b = G.boss;
      p.bag.length = 0; for (let i = 0; i < 16; i++) p.bag.push(D.makeWeapon('wand', 1)); p.bag[0].locked = true; window.__locked = p.bag[0]; window.__dust = G.run.dust || 0;
      b.form = 2; b.act = 3; b.invuln = false; b.shield = 0; E.damageEnemy(b, 1e9, 'melee');
      window.__floor = [D.makeWeapon('axe', 3), D.makeGem(3, 2)]; for (const it of window.__floor) E.spawnPickup('item', b.pos.x + 1, b.pos.z, it);
    });
    await until(() => window.__G.pickups.some((k) => k.item?.relic), null, 200000); await shot('relic');
    await until(() => window.__G.player.bag.some((i) => i.relic) || window.__G.mode === 'win', null, 60000);
    await until(() => window.__G.mode === 'win', null, 90000);
    const r = await page.evaluate(() => { const G = window.__G, b = G.player.bag; return { gear: b.filter((i) => i.kind !== 'gem').length, relic: b.some((i) => i.relic), locked: b.includes(window.__locked), axe: b.includes(window.__floor[0]), gem: b.some((i) => i.kind === 'gem'), dust: G.run.dust - window.__dust, left: G.pickups.filter((k) => k.kind === 'item').length }; });
    check(r.relic && r.locked && r.axe && r.gem && r.gear === 3 && r.dust > 0 && !r.left, `the bag is emptied, relic, axe and gem are picked up (${JSON.stringify(r)})`);
    // nothing in the bag may go: the relic comes all the same, other gear stays
    const f = await page.evaluate(async () => {
      const D = await import('./js/data.js'), E = await import('./js/entities.js'), G = window.__G, p = G.player, b = G.boss;
      p.bag.length = 0; for (let i = 0; i < 16; i++) p.bag.push(Object.assign(D.makeWeapon('wand', 1), { locked: true }));
      const relic = Object.assign(D.makeWeapon('bow', 9), { relic: true }); E.spawnPickup('item', b.pos.x, b.pos.z, D.makeWeapon('axe', 3)); E.spawnPickup('item', b.pos.x, b.pos.z, relic);
      E.claimSpoils(true); return [p.bag.length, p.bag.includes(relic), G.pickups.filter((k) => k.kind === 'item').length];
    });
    check(f[0] === 17 && f[1] && f[2] === 1, `a locked full bag still gets the relic (${JSON.stringify(f)})`);
  }
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0], await page.evaluate(() => window.__G?.mode).catch(() => '')); fail++; await shot('fail'); }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
