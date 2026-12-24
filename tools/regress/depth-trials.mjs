#!/usr/bin/env node
// Smoke test: Depth Trials (ADR 0059). Starts depth 3 as a Hunter trial with the default set, checks the hero's kit,
// the foe life / damage multipliers (live rescaling, elites apart from normal foes), that a replay keeps the layout,
// that the stairs end the trial as "cleared" and a death as "died" without touching the save slots, and that the
// default sets build for every depth.   node tools/regress/depth-trials.mjs [shot_dir]   (needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
  await page.goto(url + '?dev=1&wisp=off');
  await page.waitForFunction(() => window.__G && window.__trial && window.__G.mode === 'title', null, { timeout: 90000 });
  // a run in slot 1 that must survive the trial
  await page.evaluate(() => localStorage.setItem('seraphfall.slot.1', JSON.stringify({ marker: 'keep-me' })));
  // the setup screen opens and renders
  await page.evaluate(() => window.__trial.open());
  const setupText = await page.evaluate(() => document.getElementById('trial').innerText);
  check(/Depth Trials/.test(setupText) && /Multipliers/.test(setupText) && /Tuning table/.test(setupText), 'setup screen renders');
  if (shots) await page.screenshot({ path: `${shots}/trial-setup.png` });
  // default sets for every depth and tier build
  const sets = await page.evaluate(() => [0, 1, 2].flatMap((t) => [1, 2, 3, 4, 5, 6, 7, 8].map((d) => { const c = window.__trial.defaultSet('bow', d, t); return { t, d, lvl: c.lvl, il: c.gear.main?.il ?? 0, gems: (c.gear.main?.gems || []).map((g) => `${g.c}${g.t}`).join(','), armor: (c.gear.armor?.gems || []).map((g) => `${g.c}${g.t}`).join(',') }; })));
  check(sets.length === 24 && sets.every((s) => s.lvl >= 1), 'default sets build for every depth and tier');
  console.log('     Normal sets:', sets.filter((s) => s.t === 0).map((s) => `D${s.d} L${s.lvl} il${s.il} w[${s.gems}] a[${s.armor}]`).join(' | '));
  // start depth 3, Hunter, default set
  await page.evaluate(() => { window.__trial.setMults(0, 3, { nd: 1, nh: 1, ed: 1, eh: 1 }); window.__trial.start({ path: 'bow', hero: 'archer', tier: 0, depth: 3, set: 'default' }); });
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 3 && window.__G.trial, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  const a = await page.evaluate(() => {
    const G = window.__G, p = G.player;
    return { lvl: p.lvl, il: p.eq.main.il, kind: p.eq.main.kind, ring2: !!p.eq.ring2, seed: G.levelSeed, foes: G.enemies.filter((e) => !e.dead).map((e) => ({ hp: e.maxHp, el: !!(e.named || e.elite || e.keybearer || e.guardian || e.uber) })), badge: document.getElementById('trialBadge').classList.contains('show') };
  });
  check(a.lvl === 1 && a.il === 2 && a.kind === 'bow', `hero carries the depth-3 default set (level ${a.lvl}, il ${a.il}, ${a.kind})`);
  check(a.badge, 'trial badge shows');
  // life multipliers: normal x2, elites x3, rescaled live
  await page.evaluate(() => window.__trial.setMults(0, 3, { nd: 1, nh: 2, ed: 1, eh: 3 }));
  await page.waitForTimeout(400);
  const b = await page.evaluate(() => window.__G.enemies.filter((e) => !e.dead).map((e) => e.maxHp));
  const ratios = b.map((hp, i) => hp / a.foes[i].hp);
  const okN = a.foes.every((f, i) => Math.abs(ratios[i] - (f.el ? 3 : 2)) < 0.05);
  check(okN && a.foes.some((f) => f.el), `foe life rescaled live: normal x2, elites x3 (${a.foes.length} foes, ${a.foes.filter((f) => f.el).length} elites)`);
  // damage multiplier: a normal foe's hit x1.5 vs x1
  const dmg = await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js'), recap = await import('./js/recap.js');
    const e = G.enemies.find((x) => !x.dead && !(x.named || x.elite || x.keybearer || x.guardian || x.uber));
    const hit = () => { const p = G.player; p.iframes = 0; p.hp = p.stats.maxHp; ent.damagePlayer(40, undefined, undefined, recap.foeSrc(e, 'Test')); return p.stats.maxHp - p.hp; };
    const d1 = hit();
    window.__trial.setMults(0, 3, { nd: 1.5, nh: 2, ed: 1, eh: 3 });
    const d2 = hit();
    return { d1, d2 };
  });
  check(dmg.d2 > dmg.d1 * 1.35 && dmg.d2 < dmg.d1 * 1.65, `normal foe damage x1.5 (${dmg.d1} -> ${dmg.d2})`);
  // the stairs end the trial as cleared
  await page.evaluate(() => { const G = window.__G; G.player.hp = G.player.stats.maxHp; window.__dbg.down(); });
  await page.waitForFunction(() => window.__G.mode === 'trial', null, { timeout: 5000 }).catch(() => {});
  const c = await page.evaluate(() => ({ mode: window.__G.mode, res: window.__trial.results().at(-1), text: document.getElementById('trial').innerText }));
  check(c.mode === 'trial' && c.res?.outcome === 'cleared' && c.res.depth === 3 && /cleared/.test(c.text), 'stairs down end the trial as cleared');
  check(c.res?.mults?.nd === 1.5 && c.res?.mults?.eh === 3, 'result carries the multipliers');
  if (shots) await page.screenshot({ path: `${shots}/trial-cleared.png` });
  // replay: same layout
  await page.evaluate(() => window.__trial.replay(false));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 3, null, { timeout: 30000 });
  const seed2 = await page.evaluate(() => window.__G.levelSeed);
  check(seed2 === a.seed, 'replay keeps the layout seed');
  // death ends the trial as died, the slot is untouched
  await page.evaluate(() => { const p = window.__G.player; p.hp = 0; p.dead = true; p.deadT = 1.7; }); // past the fall (headless frames are slow)
  await page.waitForFunction(() => window.__G.mode === 'trial', null, { timeout: 20000 }).catch(() => {});
  const d = await page.evaluate(() => ({ mode: window.__G.mode, res: window.__trial.results().at(-1), slot: localStorage.getItem('seraphfall.slot.1') }));
  check(d.mode === 'trial' && d.res?.outcome === 'died', `death ends the trial as died (${d.mode}, ${d.res?.outcome})`);
  check(!!d.slot && JSON.parse(d.slot).marker === 'keep-me', 'the save slot is untouched');
  // F7 panel during play, multipliers stop after leaving
  await page.evaluate(() => window.__trial.replay(false));
  await page.waitForFunction(() => window.__G.mode === 'play', null, { timeout: 30000 });
  await page.keyboard.press('F7');
  await page.waitForTimeout(300);
  const panel = await page.evaluate(() => ({ mode: window.__G.mode, text: document.getElementById('trial').innerText }));
  check(panel.mode === 'trial' && /Replay depth 3/.test(panel.text), 'F7 opens the trial panel in play');
  if (shots) await page.screenshot({ path: `${shots}/trial-panel.png` });
  await page.keyboard.press('F7');
  await page.waitForTimeout(200);
  check(await page.evaluate(() => window.__G.mode === 'play'), 'F7 closes it again');
  // mid-run settings: the pause menu leads there, a new gear set is equipped in place, nothing restarts
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const prow = await page.evaluate(() => [...document.querySelectorAll('#pause .opt')].at(-2).textContent);
  check(/Trial settings/.test(prow), `pause menu offers the trial settings (${prow})`);
  const before = await page.evaluate(() => ({ seed: window.__G.levelSeed, x: window.__G.player.pos.x, il: window.__G.player.eq.main.il, foes: window.__G.enemies.filter((e) => !e.dead).length }));
  await page.evaluate(() => [...document.querySelectorAll('#pause .opt')].at(-2).click());
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__G.mode === 'trial' && /Back to the fight/.test(document.getElementById('trial').innerText)), 'trial settings open from the pause menu');
  await page.evaluate(() => { const sel = document.getElementById('trialRunSet'); const o = [...sel.options].find((x) => x.value === 'default' && !x.selected) || [...sel.options].find((x) => !x.selected); sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate(() => window.__trial.setMults(0, 3, { nd: 1.2, nh: 1, ed: 1, eh: 1 }));
  await page.evaluate(() => { const b = document.querySelector('#trial [data-act="applyset"]'); if (b) b.click(); });
  await page.evaluate(() => document.querySelector('#trial [data-act="close"]').click());
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ mode: window.__G.mode, seed: window.__G.levelSeed, x: window.__G.player.pos.x, foes: window.__G.enemies.filter((e) => !e.dead).length, m: window.__trial.state().mults.nd }));
  check(after.mode === 'play' && after.seed === before.seed && Math.abs(after.x - before.x) < 0.5 && after.foes === before.foes && after.m === 1.2, 'settings changed mid-run without a restart (same depth, place, foes)');
  // pack size (on the next start) and bag size (live)
  const packA = await page.evaluate(() => window.__G.enemies.filter((e) => !e.dead).length);
  await page.evaluate(async () => { const data = await import('./js/data.js'); window.__trial.setMults(0, 3, { ...window.__trial.mults(0, 3), pk: 2, bag: 24 }); window.__bag = data.PLAYER.bagSize; });
  check(await page.evaluate(() => window.__bag === 24), 'bag size applies at once (24)');
  await page.evaluate(() => window.__trial.replay(false));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 3, null, { timeout: 30000 });
  const packB = await page.evaluate(() => window.__G.enemies.filter((e) => !e.dead).length);
  check(packB > packA * 1.4, `pack size x2 on the restart (${packA} -> ${packB} foes)`);
  await page.evaluate(() => window.__trial.setMults(0, 3, { ...window.__trial.mults(0, 3), pk: 1, bag: 16 }));
  // omens: fixed per depth, live mid-run, kept on replay, back to the roll
  await page.evaluate(() => window.__trial.setMults(0, 3, { ...window.__trial.mults(0, 3), om: ['glass', 'hoard', 'darkness'] }));
  check(await page.evaluate(() => window.__G.mods.length === 2 && window.__G.mods.includes('glass') && window.__G.mods.includes('hoard')), 'omens set mid-run apply at once, Lights Out is dropped outside heaven (ADR 0107)');
  await page.evaluate(() => window.__trial.replay(false));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 3, null, { timeout: 30000 });
  check(await page.evaluate(() => window.__G.mods.join() === 'glass,hoard'), 'fixed omens kept on the restart');
  await page.keyboard.press('F7'); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('#trial [data-act="omen"][data-v="haste"]').click());
  check(await page.evaluate(() => window.__G.mods.includes('haste') && /Omens/.test(document.getElementById('trial').innerText)), 'omen buttons in the trial settings toggle an omen live');
  await page.evaluate(() => document.querySelector('#trial [data-act="omenroll"]').click());
  check(await page.evaluate(() => window.__G.mods.join() === (window.__G.modsRolled || []).join() && window.__trial.mults(0, 3).om === null), 'back to the rolled omens');
  await page.evaluate(() => document.querySelector('#trial [data-act="close"]').click());
  // Uber Elites: phase 2 at half life, follow-up circle after an attack, both switchable per depth
  const ub = await page.evaluate(async () => {
    const G = window.__G, p = G.player, gfx = await import('./js/gfx.js');
    const e = G.enemies.find((f) => f.uber && !f.dead);
    if (!e) return { none: true };
    e.active = true; e.pos.x = p.pos.x + 2; e.pos.z = p.pos.z; e.opened = true;
    const sp = e.speed;
    e.hp = Math.round(e.maxHp * 0.4);
    await new Promise((r) => setTimeout(r, 400));
    const enraged = !!e.enraged && e.speed > sp * 1.2;
    e._wasBusy = true; e.state = 'chase'; e.gap = null;
    await new Promise((r) => setTimeout(r, 400));
    const circle = gfx.telegraphsAt(p.pos.x, p.pos.z, 0.5).length > 0;
    return { enraged, circle };
  });
  check(ub.none || ub.enraged, `an Uber Elite enrages at half life (${JSON.stringify(ub)})`);
  check(ub.none || ub.circle, 'an Uber Elite attack is followed by a red circle under the hero');
  // bolt stream: a bolt-casting Uber Elite follows its bolt with faster ones (always on)
  const bs = await page.evaluate(async () => {
    const G = window.__G, el = await import('./js/elites.js');
    const e = G.enemies.find((f) => f.uber && !f.dead);
    if (!e) return { none: true };
    G.player.iframes = 99;
    e.state = 'chase'; e.gap = null; e._stream = null;
    e.active = true; e.pos.x = G.player.pos.x + 4; e.pos.z = G.player.pos.z;
    el.uberStream(e);
    const queued = e._stream ? e._stream.n : 0, seen = new Set();
    for (let i = 0; i < 200 && (e._stream || i < 5); i++) {
      for (const q of G.projs) if (q.by?.what === 'Bolt stream') seen.add(q);
      await new Promise((r) => requestAnimationFrame(r));
    }
    G.player.iframes = 0;
    return { queued, on: seen.size, max: el.ELITES.uber.stream.extra };
  });
  check(bs.none || (bs.queued === bs.max && bs.on >= 1), `an Uber Elite's bolt is followed by a bolt stream (${JSON.stringify(bs)})`);
  // reinforcements: an Uber Elite left alone calls for aid; the trial knob sets how many (0 = none)
  const aid = await page.evaluate(async () => {
    const G = window.__G, el = await import('./js/elites.js'), S = el.ELITES.uber.summon;
    const e = G.enemies.find((f) => f.uber && !f.dead);
    if (!e) return { none: true };
    for (const f of G.enemies) if (f !== e && Math.hypot(f.pos.x - e.pos.x, f.pos.z - e.pos.z) < 14) { f.dead = true; f.hp = 0; }
    const wait = S.wait, tell = S.tell; S.wait = 0.05; S.tell = 0.1;
    e.active = true; e._aidT = 0; e._aloneT = 0; G.player.iframes = 99;
    const n0 = G.enemies.filter((f) => f.summoned).length;
    for (let i = 0; i < 300 && G.enemies.filter((f) => f.summoned).length === n0; i++) await new Promise((r) => requestAnimationFrame(r));
    const got = G.enemies.filter((f) => f.summoned).length - n0;
    window.__trial.setMults(0, 3, { ...window.__trial.mults(0, 3), sm: 0 });
    for (const f of G.enemies) if (f.summoned) { f.dead = true; f.hp = 0; }
    e._aidT = 0; e._aloneT = 0;
    for (let i = 0; i < 60; i++) await new Promise((r) => requestAnimationFrame(r));
    const off = G.enemies.filter((f) => f.summoned && !f.dead).length;
    window.__trial.setMults(0, 3, { ...window.__trial.mults(0, 3), sm: 1 });
    S.wait = wait; S.tell = tell; G.player.iframes = 0;
    return { got, off, sm0: window.__trial.mults(0, 3).sm };
  });
  check(aid.none || (aid.got >= 1 && aid.off === 0), `an Uber Elite left alone calls for aid; knob 0 = none (${JSON.stringify(aid)})`);
  // gems: give now (F7) and bring on every (re)start
  await page.evaluate(() => window.__trial.panel());
  await page.waitForTimeout(200);
  const gNow = await page.evaluate(() => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; };
    set('tgC', 'emerald'); set('tgC2', ''); set('tgT', '2'); set('tgN', '3');
    document.querySelector('#trial [data-act="gemnow"]').click();
    const st = window.__G.player.bag.find((b) => b.kind === 'gem' && b.gem === 'emerald' && b.t === 2 && !b.gem2);
    return st?.n ?? 0;
  });
  check(gNow >= 3, `gems given at once land in the pouch (${gNow} Flawless Emeralds)`);
  await page.evaluate(() => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; };
    set('tgC', 'ruby'); set('tgC2', 'emerald'); set('tgT', '3'); set('tgN', '1');
    document.querySelector('#trial [data-act="gemadd"]').click();
  });
  await page.evaluate(() => window.__trial.replay(false));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 3, null, { timeout: 30000 });
  const gLeg = await page.evaluate(() => window.__G.player.bag.filter((b) => b.kind === 'gem').map((b) => b.name));
  check(gLeg.some((n) => /Legendary Perfect/.test(n) && /Ruby/.test(n) && /Emerald/.test(n)), `gems to bring are in the pouch after a replay (${gLeg.join(', ')})`);
  await page.evaluate(() => { window.__trial.panel(); document.querySelector('#trial [data-act="gemdel"]')?.click(); document.querySelector('#trial [data-act="close"]')?.click(); });
  // depth 1 fresh hero
  await page.evaluate(() => window.__trial.start({ path: 'bow', hero: 'ranger', tier: 0, depth: 1, set: 'default' }));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 1, null, { timeout: 30000 });
  const f = await page.evaluate(() => ({ lvl: window.__G.player.lvl, name: window.__G.player.eq.main.name, hero: window.__G.player.hero }));
  check(f.lvl === 1 && /Worn Shortbow/.test(f.name) && f.hero === 'ranger', `depth 1: fresh Ranger with starting gear (${f.name})`);
  if (shots) { await page.keyboard.press('F7'); await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/trial-panel2.png` }); await page.keyboard.press('F7'); }
  // a reload during a trial starts it again from the depth's start
  await page.reload();
  await page.waitForFunction(() => window.__G && window.__G.mode === 'play' && window.__G.trial && window.__G.level === 1, null, { timeout: 90000 }).catch(() => {});
  check(await page.evaluate(() => !!(window.__G?.trial && window.__G.level === 1 && window.__G.player?.hero === 'ranger')), 'a reload restarts the trial');
  // a dev run snapshots each new depth; F7 offers to replay it as a trial
  await page.evaluate(() => { window.__trial.panel(); });
  await page.evaluate(() => document.querySelector('#trial [data-act="title"]').click());
  await page.waitForFunction(() => window.__G.mode === 'title' && !window.__G.trial, null, { timeout: 10000 });
  await page.evaluate(() => { localStorage.removeItem('seraphfall.slot.2'); window.__save.use(2); window.__dbg.run('bow', 'archer'); });
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player && window.__G.level === 1, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  // the shipped depth tuning (DEPTH_TUNE) acts in a normal run: Normal depth 1 = Chris' approved values
  const ship = await page.evaluate(async () => {
    const tm = await import('./js/trialmul.js');
    const foes = window.__G.enemies.filter((e) => !e.dead && !e.isBoss);
    const n = foes.find((e) => !tm.trialElite(e));
    return { on: tm.TM.on, nd: tm.TM.ship?.nd, pk: tm.TM.ship?.pk, fit: n?._trialHp, mul: tm.trialDmgMul(n) };
  });
  check(!ship.on && ship.nd === 1.1 && ship.pk === 1.1 && ship.fit === 1.05 && ship.mul === 1.1, `a normal run uses the shipped depth-1 tuning (${JSON.stringify(ship)})`);
  await page.evaluate(() => window.__trial.panel()); // F7 opens the playtest tools in a normal run (ADR 0087)
  await page.waitForTimeout(300);
  const snapTxt = await page.evaluate(() => document.getElementById('trial').innerText);
  check(/Replay depth 1 as a trial/.test(snapTxt), 'a dev run offers to replay its depth as a trial');
  await page.evaluate(() => document.querySelector('#trial [data-act="fromsnap"]').click());
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.trial, null, { timeout: 30000 }).catch(() => {});
  const fs = await page.evaluate(() => ({ trial: !!window.__G.trial, set: window.__trial.state()?.setLabel, slot2: !!localStorage.getItem('seraphfall.slot.2') }));
  check(fs.trial && /snapshot/i.test(fs.set || ''), `replayed from the snapshot (${fs.set})`);
  check(fs.slot2, 'the dev run stays saved in its slot');
  check(errors.length === 0, `no page errors (${errors.length})`);
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
