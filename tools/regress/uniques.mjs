#!/usr/bin/env node
// Smoke test: the Unique bosses (ADR 0088). Part 1: the draw shows all twelve over the three difficulties and never
// repeats, players never meet one, every depth finds room for the lair. Part 2: F7 in a dev run puts one here and takes
// it away, builds one into a depth, a reload keeps it, its death pays and stays. Parts 7 and 8: leaving the depth heals it. Part 3: the Lab's picker; 4 and 5: all
// twelve fights end in the Lab (six each), nothing of them stays behind, the Tithe-Taker gives every gem back.
// Part 10: the Depth Trials hold the boss too, on every difficulty; so does a normal run on Nightmare and Judgement.
//   node tools/regress/uniques.mjs [shot_dir] [part]   (default all; run the parts side by side to save time.
// Serves the repo itself; needs playwright.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2], part = +(process.argv[3] || 0);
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
const open = async (q, wait) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
  await page.goto(url + q); await page.waitForFunction(wait, null, { timeout: 90000 });
  return page;
};
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
const inPlay = (page, L) => page.waitForFunction((l) => { const G = window.__G; return G.mode === 'play' && G.level === l && G.player && !G.player.dead; }, L, { timeout: 60000 });

async function rules() {
  const page = await open('?wisp=off', () => window.__G && window.__save && window.__G.mode === 'title');
  const r = await page.evaluate(async () => {
    const U = await import('./js/uniques.js'), D = await import('./js/dungeon.js'), G0 = window.__G;
    const set = [0, 1, 2].map((t) => { G0.run = {}; return U.UNIQUE_DEPTHS.map((d) => U.uniqueOfDepth(d, t)).join(); }); G0.run = null;
    localStorage.setItem('seraphfall.uniques', '1'); const player = U.uniqueDepths().join(), shipped = U.UNIQUE.released; localStorage.clear();
    // depth 2 released alone, for a player: it has its boss, the others don't, the set is not complete
    const G = window.__G, was = G.run; U.UNIQUE.released = [2];
    G.run = {}; const one = { on: [2, 4, 6, 8].map((d) => U.uniqueDrawOn(d)), all: U.uniqueDrawOn(), built: [1, 2, 4, 6, 8].map((d) => !!U.uniqueToBuild({}, d)) };
    G.run = {}; one.kept = U.uniqueToBuild({}, 2, true) === null && !G.run.uniques?.seen?.[2]; G.run = was;
    // runs from before ADR 0151 name bosses that are gone: the depth's own one stands in, 'none' stays none
    G.run = {}; one.old = [[2, 'moth'], [4, 'bell'], [6, 'pilgrim'], [8, 'nurse'], [2, 'none'], [6, 'concord']].map(([d, uq]) => U.uniqueToBuild({ uq }, d, true)).join(); G.run = was;
    U.UNIQUE.released = [2, 4, 6, 8]; one.full = U.uniqueDrawOn(); U.UNIQUE.released = shipped;
    const lairs = {};
    for (const L of U.UNIQUE_DEPTHS) {
      lairs[L] = { n: 0, small: 0, none: 0, onPath: 0 };
      for (let i = 0; i < 60; i++) {
        const m = D.generate(L, { lair: 'x' }), q = U.lairOf(m); if (q) lairs[L].n++; if (q && (q.w < 16 || q.h < 14)) lairs[L].small++; if (q && (q.start || q.stairs || q.boss)) lairs[L].onPath++;
        if (U.lairOf(D.generate(L))) lairs[L].none++;
      }
    }
    return { set, ids: U.UNIQUE_IDS.length, player, released: shipped.join(), one, lairs };
  });
  check(r.ids === 4 && r.set.every((s) => s === 'sexton,tithe,concord,recorder'), `the same four bosses on every difficulty (${r.set[0]})`);
  check(r.one.old === 'sexton,tithe,concord,recorder,,concord', `a boss that is gone becomes the depth's own one (${r.one.old})`);
  check(r.player === r.released, `a player gets the released depths only (${r.released}), even with the draw switched on in storage`);
  check(r.one.on.join() === 'true,false,false,false' && r.one.built.join() === 'false,true,false,false,false' && !r.one.all && r.one.full && r.one.kept, `depth 2 released alone: its boss, none below, not the full set (${JSON.stringify(r.one)})`);
  for (const [L, x] of Object.entries(r.lairs)) check(x.n === 60 && !x.small && !x.onPath && !x.none, `depth ${L}: ${x.n} of 60 maps carve the lair, none without being asked (${JSON.stringify(x)})`);
  await page.context().close();
}

async function run() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1);
  await page.evaluate(() => { for (const e of window.__G.enemies) e.active = false; window.__G.player.iframes = 1e9; });
  await page.keyboard.press('F7'); await page.waitForTimeout(500);
  const panel = await page.evaluate(() => document.getElementById('runTools').innerText);
  check(/Unique boss/i.test(panel) && /Put here now/.test(panel) && /Boss of depth 1/.test(panel), 'F7 shows the Unique rows');
  await shot(page, 'uniques-panel.png');
  await page.evaluate(() => [...document.querySelectorAll('#runTools .rt')].find((x) => /^Put here now/.test(x.textContent)).click()); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.__G.enemies.filter((e) => e.unique && !e.dead).length === 1 && window.__G.run.cheat === true), 'one stands in front of the hero, the run is marked');
  await page.evaluate(() => window.__dbg.unique('recorder')); await page.evaluate(() => window.__dbg.unique('tithe'));
  check(await page.evaluate(() => window.__G.enemies.filter((e) => e.unique && !e.dead).map((e) => e.unique).join() === 'tithe'), 'a second one replaces the first');
  const hunters = () => page.evaluate(async () => { const { updateHunters } = await import('./js/entities.js'), G = window.__G; for (let i = 0; i < 5; i++) { G.hunt = { t: 0 }; updateHunters(0.1); } return G.enemies.filter((e) => e.hunter && !e.dead).length; });
  await page.evaluate(() => { window.__G.enemies.find((e) => e.unique && !e.dead).active = true; });
  const during = await hunters();
  await page.evaluate(() => window.__dbg.unique());
  const after = await hunters();
  check(during === 0 && after > 0, `no hunting pack joins a boss fight (${during}), they come again afterwards (${after})`);
  check(await page.evaluate(() => !window.__G.enemies.some((e) => (e.unique || e.prop) && !e.dead)), 'and it can be taken away');
  // leaving the lair: halves and phase stay as they were, until she has healed up at home
  const left = await page.evaluate(async () => {
    const U = await import('./js/uniques.js'), G = window.__G, p = G.player, home = { x: p.pos.x, z: p.pos.z }, out = {};
    const step = (e, sec) => { for (let t = 0; t < sec; t += 0.05) U.stepUnique(e, 0.05); };
    const boss = () => G.enemies.find((e) => e.unique && !e.dead);
    const leave = (e) => { p.pos.x = home.x + 500; step(e, 4.5); const gone = !e.active; p.pos.x = home.x; return gone; };
    window.__dbg.unique('concord'); let e = boss(); e.active = true; step(e, 0.2); e.S.light = 0.4; e.S.dark = 0.9; e.hp = 0.65 * e.maxHp; leave(e); e.active = true; step(e, 0.1); out.halves = [+e.S.light.toFixed(2), +e.S.dark.toFixed(2), +(e.hp / e.maxHp).toFixed(2)];
    leave(e); p.pos.x = home.x + 500; step(e, 25); out.healed = [e.S.phase, e.hp === e.maxHp]; p.pos.x = home.x; e.active = true; step(e, 0.2); out.anew = [e.S.light, e.S.dark];
    window.__dbg.unique(); return out;
  });
  check(left.healed.join() === '1,true' && left.anew.join() === '1,1', `healed up at home, she starts over (${JSON.stringify(left)})`);
  check(left.halves[0] < 0.5 && left.halves[1] > 0.85 && left.halves[1] < 1 && left.halves[2] < 0.75, "leaving her lair keeps Sister Concord's halves hurt");
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  // depth 2 with the Sexton
  await page.evaluate(() => window.__dbg.down()); await inPlay(page, 2);
  check(await page.evaluate(() => window.__G.enemies.filter((e) => e.unique).length === 1), 'depth 2 as shipped has one');
  await page.evaluate(async () => { const R = await import('./js/runtools.js'); R.editTune((t) => { t.uq = 'sexton'; }); });
  await page.evaluate(() => { window.__G.player.iframes = 1e9; });
  await page.waitForFunction(() => window.__tools.checkpoints().some((x) => x.L === 2), null, { timeout: 30000 });
  await page.evaluate(() => window.__tools.restart(2));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.enemies.some((e) => e.unique), null, { timeout: 60000 });
  const where = () => page.evaluate(async () => { const { lairOf } = await import('./js/uniques.js'); const G = window.__G, q = lairOf(G.map), e = G.enemies.find((x) => x.unique && !x.dead); return q && { id: e?.unique, inside: !!e && e.pos.x > q.x && e.pos.x < q.x + q.w && e.pos.z > q.y && e.pos.z < q.y + q.h, others: G.enemies.filter((x) => !x.unique && !x.prop && x.room === q.id).length }; });
  const a = await where();
  check(a?.id === 'sexton' && a.inside && a.others === 0, `the restarted depth has him alone in his chamber (${JSON.stringify(a)})`);
  // the reference set: on, kept over a restart and a reload, off again with nothing of the hero's own lost
  const gear = () => page.evaluate(() => { const p = window.__G.player; return { on: Object.values(p.eq).filter((it) => it?.ref).length, bagRef: p.bag.filter((it) => it?.ref).length, bag: p.bag.length, own: JSON.stringify([p.lvl, p.xp, p.picks, Object.values(p.eq).map((it) => it && [it.kind, it.name, it.il, it.gems])]), hp: p.stats.maxHp, dmg: p.eq.main.dmg }; });
  const g0 = await gear();
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  await page.evaluate(() => [...document.querySelectorAll('#runTools .rt')].find((x) => /^Wear the reference set/.test(x.textContent)).click()); await page.waitForTimeout(200);
  await shot(page, 'uniques-refset.png');
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  const g1 = await gear();
  check(g1.on === 6 && g1.dmg > g0.dmg && g1.hp > g0.hp && g1.bag === g0.bag, `F7 puts the reference set on (bow ${g0.dmg} to ${g1.dmg}, life ${g0.hp} to ${g1.hp})`);
  const held = await page.evaluate(async () => { const { makeWeapon } = await import('./js/data.js'), p = window.__G.player, it = makeWeapon('bow', 9), n = p.bag.length; p.bag.push(p.eq.main); p.eq.main = it; for (let i = 0; i < 100 && !p.eq.main.ref; i++) await new Promise((ok) => setTimeout(ok, 200)); return { ref: !!p.eq.main.ref, dmg: p.eq.main.dmg, kept: p.bag.includes(it), more: p.bag.length - n }; });
  check(held.ref && held.dmg === g1.dmg && held.kept && held.more === 1, `a better bow put on goes to the bag, the set stays whole (${JSON.stringify(held)})`);
  // from the reference set straight to the good one: only the gems differ, and it is the good one that stays on
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  await page.evaluate(() => [...document.querySelectorAll('#runTools .rt')].find((x) => /^Wear the good set/.test(x.textContent)).click()); await page.waitForTimeout(200);
  await shot(page, 'uniques-goodset.png');
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  const good = () => page.evaluate(() => { const p = window.__G.player; return { names: Object.values(p.eq).every((it) => /^Good /.test(it?.name)), gems: Object.fromEntries(Object.entries(p.eq).map(([k, it]) => [k, it.gems.map((g) => g && g.gem + g.t).join()])), crit: [p.stats.j.critMul, p.stats.j.critChance].map((v) => +v.toFixed(2)).join() }; });
  const q = await good(), gg = await gear();
  check(q.names && gg.on === 6 && !gg.bagRef && gg.dmg === g1.dmg && q.gems.main === 'sapphire2' && q.gems.off === 'emerald2,emerald2' && q.gems.armor === 'ruby2,topaz2,topaz2' && ['ring1', 'ring2', 'amulet'].every((k) => q.gems[k] === 'amethyst2') && q.crit === '0.4,0.08', `straight on to the good set, same pieces, other gems, jewellery sockets at work (${JSON.stringify(q)})`);
  const old = await page.evaluate(async () => { const G = window.__G, t = G.run.tune, e = Object.values(t).find((x) => x?.ref); e.ref.gems = 'older'; G.player.eq.main.gems = [null]; for (let i = 0; i < 100 && !G.player.eq.main.gems[0]; i++) await new Promise((ok) => setTimeout(ok, 200)); return { gem: G.player.eq.main.gems[0]?.gem, bag: G.player.bag.length }; });
  check(old.gem === 'sapphire' && old.bag === gg.bag, `a good set from before its gems changed gets the new ones (${JSON.stringify(old)})`);
  await page.evaluate(() => { window.__before = window.__G.player; window.__tools.restart(2); }); // the hero is made anew
  await page.waitForFunction(() => { const G = window.__G; return G.mode === 'play' && G.player !== window.__before && G.player.eq.main?.ref; }, null, { timeout: 30000 }).catch(() => {});
  const g2 = await gear();
  check(g2.on === 6 && g2.hp === gg.hp && (await good()).names, `a restart of the depth keeps the good set on (${g2.on} pieces)`);
  await page.evaluate(() => window.__save.now()); await page.reload();
  const back = async () => { await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 }); if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter'); await inPlay(page, 2); await page.waitForTimeout(500); };
  await back();
  const b = await where();
  check(b?.id === 'sexton' && b.inside, 'a reload keeps him');
  await page.waitForTimeout(1000); const g3 = await gear();
  await page.evaluate(async () => { (await import('./js/refset.js')).dropRef(); }); await page.waitForTimeout(1500);
  const g4 = await gear();
  check(g3.on === 6 && g3.hp === gg.hp && g4.on === 0 && !g4.bagRef && g4.own === g0.own, 'so does a reload, and the own gear, level and picks come back as they were');
  const c = await page.evaluate(async () => {
    const { damageEnemy } = await import('./js/entities.js'), G = window.__G, e = G.enemies.find((x) => x.unique), n = G.pickups.length;
    window.__G.player.iframes = 1e9; e.active = true; e.invuln = false; e.takeMul = 1; for (let i = 0; i < 40 && !e.dead; i++) damageEnemy(e, e.maxHp, 'phys', { noMod: true });
    return { dead: e.dead, drops: G.pickups.length - n, rec: JSON.stringify(G.run.uniques.dead) };
  });
  check(c.dead && c.drops >= 3, `he dies and pays (${JSON.stringify(c)})`);
  await page.waitForTimeout(1200); await page.evaluate(() => window.__save.now()); await page.reload(); await back();
  check(!(await where())?.id, 'after another reload he stays dead');
  await page.context().close();
}

async function lab(half) {
  const page = await open('?lab&nosave&mods=off&dev=1', () => !!window.__lab);
  await page.evaluate(() => window.__lab.ready?.());
  if (!half) {
  // the place toolbar offers this depth's boss first
  const opts = await page.evaluate(() => [...document.querySelectorAll('#labPlaceUnique option')].map((o) => o.textContent));
  check(opts.length === 5, `the Lab offers all four to place (${opts.length - 1})`);
  await page.evaluate(() => { const d = document.querySelector('[data-s="depth"]'); d.value = 6; d.dispatchEvent(new Event('change', { bubbles: true })); });
  const first = await page.evaluate(() => { const s = document.querySelector('#labPlaceUnique'), g = s.querySelector('optgroup'); const o = { label: g.label, n: g.children.length }; s.value = 'concord'; s.dispatchEvent(new Event('change', { bubbles: true })); return o; });
  check(/depth 6/.test(first.label) && first.n === 1, 'the one made for the depth comes first');
  await page.locator('#labMap').scrollIntoViewIfNeeded(); await page.locator('#labMap').click({ position: { x: 180, y: 40 } });
  check(await page.evaluate(() => /Unique: Sister Concord/.test(document.getElementById('labSit').textContent) && !!document.querySelector('#labSide [data-e="unique"]')), 'a click places one, the side panel edits it');
  await shot(page, 'uniques-lab.png');
  }
  const all = half ? await page.evaluate(() => Object.keys(window.__lab.catalogue().uniques)) : [], ids = all.filter((_, i) => i % 2 === half - 1);
  for (const id of ids) {
    const r = await page.evaluate(async (k) => {
      const U = await import('./js/uniques.js'), cat = window.__lab.catalogue().uniques[k], name = window.__lab.list('situations').find((n) => n.startsWith('Unique ') && n.endsWith(cat.name));
      const log = window.__lab.run({ character: window.__trial.defaultSet('bow', cat.depth, 0), situation: window.__lab.get('situations', name), seed: 11, bot: { skill: 'average' }, maxTime: 180 });
      const G = window.__G; return { o: log.result.outcome, t: log.result.time, hz: U.HZ.length, dark: G.darkGems?.size || 0, props: G.enemies.filter((e) => e.prop && !e.dead).length };
    }, id);
    check(['victory', 'death'].includes(r.o) && r.t > 20 && r.t < 150 && !(r.o === 'victory' && (r.hz || r.dark || r.props)), `${id}: ${r.o} after ${r.t} s, nothing left behind (${JSON.stringify(r)})`);
  }
  await page.context().close();
}
// leaving the depth heals: through the town portal, down and up the stairs, a reload
async function leaving() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1); await page.evaluate(() => window.__dbg.down()); await inPlay(page, 2);
  // wake the boss next to the hero and take 60 % of its life; one frame of its fight has to run
  const hurt = () => page.evaluate(async () => { const G = window.__G, p = G.player, e = G.enemies.find((x) => x.unique && !x.dead); for (const x of G.enemies) if (x !== e) x.active = false; p.iframes = 1e9; p.pos.x = e.pos.x + 2.5; p.pos.z = e.pos.z; e.active = true; await new Promise((ok) => setTimeout(ok, 1500)); e.hp = e.maxHp * 0.4; await new Promise((ok) => setTimeout(ok, 800)); return { on: !!e.S.on, share: e.hp / e.maxHp }; });
  const state = () => page.evaluate(() => { const G = window.__G, e = G.enemies.find((x) => x.unique && !x.dead); return e && { id: e.unique, share: +(e.hp / e.maxHp).toFixed(3), active: e.active, phase: e.S.phase, n: G.enemies.filter((x) => x.unique).length, off: +Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z).toFixed(2) }; });
  const whole = (s) => s?.share === 1 && s.phase === 1 && s.n === 1;
  const h = await hurt(); check(h.on && h.share < 0.6, `the boss of depth 2 is woken and hurt (${JSON.stringify(h)})`);
  await page.evaluate(() => { const G = window.__G, st = G.map.rooms.find((r, i) => i !== G.map.start && i !== G.map.stairs && !r.lair && !r.start && !r.stairs); window.__dbg.tp(Math.floor(st.cx), Math.floor(st.cy)); window.__dbg.town(); });
  await page.waitForFunction(() => window.__G.map?.isTown && window.__G.mode === 'play', null, { timeout: 60000 });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => /recovers fully/i.test(document.body.innerText)), 'the town says so');
  await page.evaluate(() => { const G = window.__G, [x, z] = G.built.town.spots.portal; G.portalArmed = true; window.__dbg.tp(x, z); });
  await page.waitForFunction(() => !window.__G.map?.isTown && window.__G.mode === 'play', null, { timeout: 60000 });
  const s1 = await state(); check(whole(s1) && !s1.active && s1.off < 1, `back from the town he is whole and asleep at home (${JSON.stringify(s1)})`);
  await hurt(); await page.evaluate(() => window.__dbg.down()); await inPlay(page, 3); await page.evaluate(() => window.__dbg.up()); await inPlay(page, 2);
  const s2 = await state(); check(whole(s2) && s2.id === s1.id, `so is he after the stairs (${JSON.stringify(s2)})`);
  await hurt(); await page.evaluate(() => window.__save.now()); await page.reload();
  await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 }); if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter'); await inPlay(page, 2);
  const s3 = await state(); check(whole(s3) && s3.id === s1.id, `and after a reload (${JSON.stringify(s3)})`);
  await page.context().close();
}
// all twelve, hurt into phase 2, start over at full life
async function resting() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1);
  const all = await page.evaluate(async () => {
    const U = await import('./js/uniques.js'), G = window.__G, bad = []; let n = 0;
    for (const id of U.UNIQUE_IDS) {
      U.removeUnique(); window.__dbg.unique(id); const e = G.enemies.find((x) => x.unique === id); if (!e) { bad.push(`${id}: missing`); continue; }
      const born = JSON.stringify([e.invuln || false, e.ghost || false, e.lift || 0]); G.player.iframes = 1e9; e.active = true; await new Promise((ok) => setTimeout(ok, 700)); e.hp = e.maxHp * 0.3; await new Promise((ok) => setTimeout(ok, 700));
      const foes = G.enemies.filter((x) => !x.dead).length; U.restUniques(); n++;
      const left = e.S.minions.length + e.S.props.length;
      if (e.hp !== e.maxHp || e.active || e.S.phase !== 1 || left || JSON.stringify([e.invuln || false, e.ghost || false, e.lift || 0]) !== born || G.darkGems?.size) bad.push(`${id}: ${JSON.stringify([e.hp / e.maxHp, e.active, e.S.phase, left, foes])}`);
      await new Promise((ok) => setTimeout(ok, 150));
      if (e.active === false && e.hp !== e.maxHp) bad.push(`${id}: not whole a moment later`);
    }
    return { n, bad };
  });
  check(all.n === 12 && !all.bad.length, `all twelve start over at full life (${JSON.stringify(all)})`);
  await page.context().close();
}
// a gem the Tithe-Taker holds shows as held in the inventory: its socket, its item, the stats; again whole at the end
async function held() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1);
  await page.evaluate(async () => { const G = window.__G, D = await import('./js/data.js'), p = G.player, gem = (c) => ({ id: 1e6 + Math.floor(Math.random() * 1e6), kind: 'gem', gem: c, t: 2, il: 4, name: `Flawed ${D.GEMS[c].name}` }); p.eq.main.gems[0] = gem('sapphire'); p.eq.armor.gems[0] = gem('ruby'); window.__dbg.unique('tithe'); G.enemies.find((e) => e.unique).active = true; window.__keep = setInterval(() => { p.hp = p.stats.maxHp; }, 30); });
  await page.waitForFunction(() => window.__G.darkGems?.size >= 2, null, { timeout: 120000 });
  await page.waitForFunction(() => window.__G.enemies.filter((e) => e.name === 'Chained debtor' && !e.dead).every((e) => e.mesh.children.some((c) => c.userData.dims)), null, { timeout: 60000 });
  check(true, 'the debtors wear their model');
  const see = () => page.evaluate(async () => { const I = await import('./js/inventory.js'), G = window.__G; I.openInventory(); await new Promise((ok) => setTimeout(ok, 300)); return { dark: G.darkGems?.size || 0, socks: document.querySelectorAll('#inv .sock.held').length, row: document.querySelector('#stats .heldrow')?.innerText || '' }; });
  const during = await see();
  check(during.socks === during.dark && /Tithe-Taker/i.test(during.row) && /Sapphire/.test(during.row) && /Ruby/.test(during.row), `held gems are marked in the inventory (${JSON.stringify(during)})`);
  await page.click('#inv .sock.held'); await page.waitForTimeout(200);
  check(/Held by the Tithe-Taker/.test(await page.evaluate(() => document.getElementById('detail').innerText)), 'the gem says who holds it');
  await shot(page, 'uniques-held-gem.png');
  await page.evaluate(() => document.querySelector('#inv [data-key="slot:armor"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await page.waitForTimeout(200);
  check(/Held by the Tithe-Taker/.test(await page.evaluate(() => document.getElementById('detail').innerText)), 'so does the item it sits in');
  await shot(page, 'uniques-held-item.png');
  await page.evaluate(async () => { (await import('./js/inventory.js')).closeInventory(); (await import('./js/uniques.js')).restUniques(); });
  const after = await see();
  check(!after.dark && !after.socks && !after.row, `nothing is marked once the fight is over (${JSON.stringify(after)})`);
  await page.context().close();
}
// depth 2 released alone, as a run meets it: a boss on depth 2, the same one after a reload, none on depth 4, the same
// again on Nightmare; the elites' legendary chances stay as they are
async function release() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(async () => { const { UNIQUE } = await import('./js/uniques.js'); sessionStorage.shipped = JSON.stringify(UNIQUE.released); UNIQUE.released = [2]; document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1);
  const at = () => page.evaluate(async () => { const U = await import('./js/uniques.js'), E = await import('./js/elites.js'), G = window.__G; return { id: G.enemies.find((e) => e.unique && !e.dead)?.unique || null, met: (G.run.uniques?.seen?.[2] || []).filter(Boolean), lair: !!U.lairOf(G.map), uber: E.eliteLegendaryChance?.({ uber: true }) ?? null, want: E.ELITES.uber.legendary }; });
  const layout = () => page.evaluate(() => [...window.__G.map.grid].join('') + JSON.stringify((window.__G.map.pillars || []).map((p) => [p.x, p.z])));
  const one = await at();
  await page.evaluate(() => window.__dbg.down()); await inPlay(page, 2);
  const two = await at();
  check(!one.id && two.id && two.lair && two.met.join() === two.id && (two.uber === null || two.uber === two.want), `none on depth 1, one on depth 2, elites as before (${JSON.stringify(two)})`);
  const built = await layout();
  await page.evaluate(() => window.__save.now()); await page.reload();
  await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 }); if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter'); await inPlay(page, 2);
  check((await at()).id === two.id, 'a reload brings the same one back');
  check(await layout() === built, 'on the same map: the legendary draw takes nothing from the dice the depth is built with');
  const rest = await page.evaluate(async () => {
    const U = await import('./js/uniques.js'), { RUN, setTier } = await import('./js/data.js'), G = window.__G, out = {};
    U.UNIQUE.released = [2]; // the reload brought the shipped list back
    window.__dbg.goto(4); out.four = !!G.enemies.find((e) => e.unique) || !!U.lairOf(G.map);
    const was = RUN.tier; if (setTier) setTier(1); else RUN.tier = 1; window.__dbg.goto(2); out.night = G.enemies.find((e) => e.unique)?.unique || null; out.met = G.run.uniques.seen[2].filter(Boolean).length; if (setTier) setTier(was); else RUN.tier = was; return out;
  });
  check(!rest.four && rest.night === two.id && rest.met === 2, `none on depth 4, the same one on depth 2 of Nightmare (${JSON.stringify(rest)})`);
  // as shipped: every released depth has its boss, kept over a reload; the others have none
  const ship = await page.evaluate(async () => { const { UNIQUE } = await import('./js/uniques.js'); UNIQUE.released = JSON.parse(sessionStorage.shipped); const G = window.__G, U = await import('./js/uniques.js'), out = {}; for (const d of [4, 6, 8]) { window.__dbg.goto(d); const e = G.enemies.find((x) => x.unique && !x.dead); out[d] = e ? [e.unique, U.UNIQUES[e.unique].depth] : null; } window.__dbg.goto(4); out.again = G.enemies.find((x) => x.unique && !x.dead)?.unique || null; out.list = UNIQUE.released; return out; });
  check([4, 6, 8].every((d) => ship.list.includes(d) ? ship[d]?.[1] === d : !ship[d]) && (!ship[4] || ship.again === ship[4][0]), `as shipped, a boss on every released depth and on no other (${JSON.stringify(ship)})`);
  await page.context().close();
}
// a run saved before ADR 0151, on depth 2 with the Moth Bride: alive she is Old Mattock now, slain the chamber stays empty
// and counts; the depth itself comes back as it was
async function oldSave() {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); }); await inPlay(page, 1);
  await page.evaluate(() => window.__dbg.down()); await inPlay(page, 2);
  const see = () => page.evaluate(async () => { const E = await import('./js/entities.js'), G = window.__G; return { ids: G.enemies.filter((e) => e.unique && !e.dead).map((e) => e.unique).join(), foes: G.enemies.filter((e) => !e.unique && !e.prop && !e.dead).length, grid: [...G.map.grid].join(''), old: E.oldOnes() }; });
  const was = await see();
  for (const slain of [false, true]) {
    await page.evaluate((slain) => { const G = window.__G; G.levelBuild.uq = 'moth'; G.run.uniques.seen[2] = ['moth']; G.run.uniques.dead = slain ? { '0:2': 'moth' } : {}; window.__save.now(); }, slain);
    await page.reload(); await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 }); if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter'); await inPlay(page, 2);
    const now = await see();
    check(now.ids === (slain ? '' : 'sexton') && now.grid === was.grid && now.foes === was.foes && now.old.met === 1 && now.old.slain === +slain, `an old save with the Moth Bride ${slain ? 'slain: nobody comes, she counts' : 'alive: Old Mattock stands there'}, the same depth (${JSON.stringify({ ...now, grid: undefined })})`);
  }
  await page.context().close();
}
// the Depth Trials (dev mode): Chris played Nightmare there and met no boss (2026-12-26)
async function trials() {
  const page = await open('?wisp=off&dev=1&nosave', () => window.__G?.mode === 'title' && window.__trial);
  const go = (o) => page.evaluate(async (o) => {
    window.__trial.start({ path: 'bow', hero: 'archer', set: 'default', ...o }); const G = window.__G, U = await import('./js/uniques.js');
    const e = G.enemies.find((x) => x.unique && !x.dead); return { id: e?.unique || null, depth: e && U.UNIQUES[e.unique].depth, lair: !!U.lairOf(G.map), others: G.enemies.length > 10, hp: e && Math.round(e.maxHp) };
  }, o);
  for (const tier of [0, 1, 2]) {
    const met = []; for (let depth = 1; depth <= 8; depth++) met.push([depth, await go({ tier, depth, seed: 77 + depth, uq: 'drawn' })]);
    check(met.every(([d, r]) => (d % 2 ? !r.id && !r.lair : r.id && r.depth === d && r.lair && r.others)), `a trial on difficulty ${tier} meets one boss on depths 2, 4, 6 and 8 (${met.map(([d, r]) => `${d}:${r.id || '-'}`).join(' ')})`);
  }
  const a = await go({ tier: 1, depth: 2, seed: 4242, uq: 'drawn' }), again = await page.evaluate(() => { window.__trial.replay(false); return window.__G.enemies.find((x) => x.unique)?.unique; });
  check(a.id && a.id === again, `the same layout holds the same boss again (${a.id})`);
  const pick = await go({ tier: 1, depth: 6, seed: 5, uq: 'pilgrim' }), none = await go({ tier: 1, depth: 6, seed: 5, uq: 'none' });
  check(pick.id === 'concord' && !none.id && !none.lair, 'an old setup that picked a dropped boss gets the one of the depth, "none" leaves it out');
  await go({ tier: 1, depth: 2, seed: 5, uq: 'drawn' });
  const res = await page.evaluate(async () => {
    const E = await import('./js/entities.js'), G = window.__G, e = G.enemies.find((x) => x.unique); for (let i = 0; i < 40 && !e.dead; i++) { e.active = true; e.invuln = false; e.hp = Math.min(e.hp, 1); E.damageEnemy(e, 1e6, 'myth'); }
    return { dead: e.dead, r: window.__trial.end('given up') };
  });
  check(res.dead && res.r.unique === 'sexton' && res.r.uniqueSlain === true, `the result names the boss and that it fell (${res.r.unique}, ${res.r.uniqueSlain})`);
  // the boss test on the difficulty of the setup
  const bt = await page.evaluate(async () => { window.__trial.start({ tier: 1, depth: 2, set: 'default', uq: 'none' }); window.__trial.boss('concord'); const G = window.__G, D = await import('./js/data.js'); return { tier: D.RUN.tier, foes: G.enemies.length, id: G.enemies[0]?.unique, set: G.trial.setLabel }; });
  check(bt.tier === 1 && bt.foes === 1 && bt.id === 'concord', `the boss test follows the setup's difficulty (${JSON.stringify(bt)})`);
  await page.context().close();
}
// a normal run on the harder tiers, as shipped
async function harder() {
  const page = await open('?wisp=off&dev=1&nosave', () => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow', 'archer')); await inPlay(page, 1);
  const r = await page.evaluate(async () => {
    const D = await import('./js/data.js'), G = window.__G, out = [];
    for (const t of [0, 1, 2]) { D.setTier ? D.setTier(t) : (D.RUN.tier = t, D.RUN.diff = D.DIFFICULTIES[t]); for (const d of [2, 4, 6, 8]) { window.__dbg.goto(d); out.push(G.enemies.find((e) => e.unique && !e.dead)?.unique || null); } }
    return out;
  });
  const four = 'sexton,tithe,concord,recorder'; check(r.join() === [four, four, four].join(), `a run meets the same four on every difficulty (${r})`);
  await page.context().close();
}
try {
  if (!part || part === 11) await oldSave();
  if (!part || part === 10) { await trials(); await harder(); }
  if (!part || part === 1) await rules();
  if (!part || part === 2) await run();
  if (!part || part === 3) await lab(0);
  if (!part || part === 4) await lab(1);
  if (!part || part === 5) await lab(2);
  if (!part || part === 6) await release();
  if (!part || part === 7) await leaving();
  if (!part || part === 8) await resting();
  if (!part || part === 9) await held();
} catch (e) { console.log('FAIL', e.stack); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good');
process.exit(fail ? 1 : 0);
