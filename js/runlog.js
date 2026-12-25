// Run log (ADR 0101): the bird's-eye view of a whole playthrough, for balancing with real numbers.
// The fight recorder (fightrec.js) keeps every hit of every fight. This one only counts, over a stretch of play that
// starts when the hero arrives on a depth and ends when they leave it or fall (a "leg"). When a leg ends, one document
// goes to the artifact database: time spent, every kill with its time to kill, what dropped from what, where the dust
// came from and went, damage taken by source, and which omens held when. Dev mode only; Depth Trials and the
// Balancing Lab are not logged.
//
// The leg in progress is written to localStorage together with the autosave (save.js saveNow), so both always describe
// the same moment: after a reload or a freeze the run and its counts go on from the same spot, nothing is counted
// twice. A finished leg that could not be sent stays in localStorage and is sent with the next one.
//
// Read them: collection `fightlogs`, kind 'leg' (the admin-only collection the fight recorder already uses), then
//   node tools/runlog/report.mjs <file with the documents>
// This module is imported by entities.js, save.js, town.js ..., so it imports nothing that imports them; main.js hands
// over what it needs (initRunLog).
import { G } from './state.js';
import { DEV } from './dev.js';
import { RUN, DIFFICULTIES, dustValue, gemKind, stackCount } from './data.js';
import { TM, tuneKey } from './trialmul.js';
import { scarceMana } from './scarcemana.js';

export const RUNLOG = {
  version: 1,
  collection: 'fightlogs',
  scan: 0.25,     // seconds between looks at omens, woken foes, level and F7 values
  gap: 5,         // a foe left alone for longer than this does not add to its time to kill
  low: 0.25,      // life share below which a dip counts as a close call
  keep: 40,       // finished legs kept in localStorage
  maxKills: 4000, // rows; a database document holds at most 256 KiB
};
export const KILL_COLS = 't|name|type|tier|ttk|awake|life|named|affixes';
export const DROP_COLS = 't|from|item|il|dust|upgrade';

const CUR = 'seraphfall.runlog.cur.', DONE = 'seraphfall.runlogs';
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const add = (o, k, n = 1) => { o[k] = r2((o[k] || 0) + n); };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
};

let host = { deathFacts: () => ({}), heroSheet: () => null, isUpgrade: () => false, toast: () => {}, slot: () => 1, keepHero: () => null };
let cur = null;    // the leg in progress
let src = null;    // what is dropping loot right now (a tier of foe, a chest, a secret room)
let scanT = 0, lastG = 0, wasLow = false, lastHurt = null;

const live = () => !!(cur && G.player && !G.lab && !G.trial);
const fightNo = () => { try { return +localStorage.getItem('seraphfall.fightno') || 0; } catch (e) { return 0; } };

export function initRunLog(h) {
  host = { ...host, ...h };
  window.__runlog = { current: () => cur, done: () => store.get(DONE) || [], send: sendPending, end: (why = 'manual') => endLeg(why) };
  if (DEV) sendPending();
}

// ---------------------------------------------------------------- a leg starts and ends
// what kind of foe it is, for every table
export function tierOf(e) {
  if (e.isBoss) return 'boss';
  if (e.unique) return 'unique';
  if (e.mimic) return 'mimic';
  if (e.uber) return 'uber';
  if (e.named) return 'elite';
  if (e.broodling) return 'brood';
  if (e.summoned) return 'summoned';
  return e.guardian ? 'crowned' : 'trash';
}
const baseName = (e) => (e.unique || e.isBoss || e.mimic ? e.name : e.base || e.name);
const gemsHeld = (p) => { const o = {}; for (const it of p.bag) if (it.kind === 'gem') add(o, itemKey(it), stackCount(it)); return o; };
const itemKey = (it) => (it.kind === 'gem' ? `${it.gem2 ? 'legendary ' : ''}${gemKind(it)} ${it.t}` : it.kind);
const foeCount = () => { const o = {}; for (const e of G.enemies) if (!e.dead && !e.prop) add(o, tierOf(e)); return o; };

// The hero stands on a depth (main.js: a new run, the stairs, rising, a reload). how: 'start' | 'down' | 'up' |
// 'rise' | 'restart' | 'resume' | 'ascend'
export function beginLeg(how) {
  cur = null; src = null; lastG = G.time; lastHurt = null; wasLow = false; scanT = 0;
  if (!DEV || G.lab || G.trial || !G.player || !G.run) return;
  const slot = host.slot(), kept = store.get(CUR + slot), p = G.player;
  if (kept) {
    if (how === 'resume' && kept.run === G.run.logId && kept.depth === G.level && kept.tier === RUN.tier && kept.seed === G.levelSeed) {
      cur = kept; cur.reloads++; return;
    }
    cur = kept; endLeg(kept.run === G.run.logId ? 'lost' : 'abandoned', true); // its hero is gone, no sheet at the end
  }
  const now = new Date().toISOString();
  G.run.logId ||= now.replace(/[-:]/g, '').replace(/\..*/, '');
  const mine = (store.get(DONE) || []).filter((d) => d.run === G.run.logId);
  const no = Math.max(G.run.logLeg || 0, ...mine.map((d) => d.leg)) + 1;
  G.run.logLeg = no;
  cur = {
    kind: 'leg', version: RUNLOG.version, run: G.run.logId, leg: no, at: now, how,
    depth: G.level, seed: G.levelSeed, tier: RUN.tier, difficulty: DIFFICULTIES[RUN.tier]?.name, biome: G.biome?.id || null,
    path: p.path, hero: p.hero, hardcore: !!G.run.hardcore, deathsBefore: G.run.deaths || 0, forgotten: !!G.depthReset,
    reloads: 0, clock: 0, wall: 0, time: { explore: 0, combat: 0, town: 0 }, menus: {}, townVisits: 0,
    start: { ...stand(p), foes: foeCount(), fight: fightNo() + 1, sheet: host.heroSheet(p) },
    values: { ...(TM.ship || {}) }, omens: [], levels: [], tunes: [], notes: [],
    kills: [], drops: [], orbs: { hp: 0, mana: 0, hpTaken: 0, manaTaken: 0 }, picked: {},
    dustIn: {}, dustOut: {}, altar: [], given: {}, counts: {},
    dealt: { total: 0, byTier: {}, bySkill: {} }, taken: { total: 0, hits: 0, bySource: {}, byTier: {} },
    low: { dips: 0, min: 1 },
  };
  scan(); // the omens the depth was rolled with hold from second 0
}
const stand = (p) => ({ lvl: p.lvl, xp: Math.round(p.xp), dust: G.run.dust || 0, bag: p.bag.filter((it) => it.kind !== 'gem').length, gems: gemsHeld(p) });

// why: 'down' | 'up' | 'death' | 'won' | 'restart' | 'abandoned' | 'lost'
// the post mortem of this death (postmortem.js, ADR 0092) as plain text: every fact that applied, `shown` marks the
// ones on the death screen; `fight` is what the facts were worked out from. New facts there show up here by themselves.
function postMortemNow() {
  const pm = window.__pm;
  if (!pm?.points) return null;
  const most = pm.PM.max, plain = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  try {
    const extra = host.deathFacts(), shown = new Set(pm.points(extra).map((o) => o.id));
    pm.PM.max = 99;
    const facts = pm.points(extra).map((o) => ({ id: o.id, shown: shown.has(o.id), w: r2(o.w), val: plain(o.val), text: plain(o.text), sub: plain(o.sub) }));
    // the plain counters of the fight; its lists of foes and attacks are in `taken` and in the recorded fight
    const f = pm.fight?.(), fight = f && {};
    for (const [k, v] of Object.entries(f || {})) if (typeof v === 'number') fight[k] = r2(v); else if (k === 'casts' || k === 'spent') fight[k] = { ...v };
    return { facts, fight: fight || null };
  } catch (e) { console.warn('run log: no post mortem', e); return null; } finally { pm.PM.max = most; }
}
export function endLeg(why, gone = false) {
  if (!cur || (!gone && !live())) return null;
  if (!gone) scan();
  const c = cur, p = G.player; cur = null; src = null;
  c.outcome = why; c.ended = new Date().toISOString(); c.id = `run-${c.run}-${String(c.leg).padStart(2, '0')}`;
  for (const o of c.omens) o.to ??= r1(c.clock);
  if (!gone) {
    // everything the hero owns, so a trial can start from exactly here (trial.js keepHero, applyKit `carry`)
    c.end = { ...stand(p), foesLeft: foeCount(), fight: fightNo(), sheet: host.heroSheet(p), carry: JSON.parse(JSON.stringify({ bag: p.bag, gemLocks: p.gemLocks || [], dust: G.run.dust || 0, xp: p.xp, levelUps: p.levelUps || 0 })) };
    if (why === 'down' || why === 'won') { try { c.keptAs = host.keepHero(); } catch (e) { console.warn('run log: hero not kept', e); } }
    if (why === 'death') { c.killedBy = lastHurt; c.postMortem = postMortemNow(); }
    c.god = !!G.god; c.cheat = !!G.run.cheat;
    // whatever moved the dust without telling us (should be 0)
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    c.dustUnexplained = r2(c.end.dust - c.start.dust - sum(c.dustIn) + sum(c.dustOut));
  }
  for (const k of ['clock', 'wall']) c[k] = r1(c[k]);
  for (const o of [c.time, c.menus, c.stride || {}]) for (const k in o) o[k] = r1(o[k]);
  c.killCols = KILL_COLS; c.dropCols = DROP_COLS;
  c.summary = summarize(c);
  const done = store.get(DONE) || [];
  done.push(c);
  while (done.length > RUNLOG.keep) done.shift();
  while (!store.set(DONE, done) && done.length > 1) done.shift(); // storage full: the oldest go
  store.set(CUR + host.slot(), null);
  sendPending(c);
  if (!gone) host.toast(`Depth ${c.depth} logged: ${c.kills.length} kills in ${Math.round((c.time.explore + c.time.combat) / 60)} min, ${c.drops.length} drops`, 'gold');
  return c;
}
// written with the autosave: the counts and the run describe the same moment
export function keepLeg() { if (live()) store.set(CUR + host.slot(), cur); }
export function dropLeg() { cur = null; } // back to the title: the leg waits in storage with its run

let sending = Promise.resolve();
function sendPending(first = null) {
  sending = sending.then(async () => {
    let db = null;
    try { db = (await window.claude?.use?.('db')) || null; } catch (e) { /* no database here */ }
    if (!db) return;
    const list = (store.get(DONE) || []).filter((d) => !d.sent);
    if (first && !list.some((d) => d.id === first.id)) list.push(first); // it did not fit into localStorage
    for (const d of list) {
      try { await db.collection(RUNLOG.collection).doc(d.id).set(JSON.parse(JSON.stringify(d))); } catch (e) { console.warn('run log: not sent, kept here', e?.code || e, e?.message || ''); return; }
      const all = store.get(DONE) || [], x = all.find((o) => o.id === d.id);
      // the database has it now: only a stub stays here, localStorage is small
      if (x) { all[all.indexOf(x)] = { id: d.id, kind: 'leg', run: d.run, leg: d.leg, depth: d.depth, outcome: d.outcome, sent: true, summary: d.summary }; store.set(DONE, all); }
    }
  });
  return sending;
}

// ---------------------------------------------------------------- every frame (main.js loop)
export function tickRunLog(rawDt) {
  if (!live()) return;
  src = null;
  const d = Math.min(0.5, Math.max(0, rawDt)), step = G.time - lastG; lastG = G.time;
  cur.wall += d;
  if (G.mode !== 'play') { if (G.mode !== 'dead') cur.menus[G.mode] = (cur.menus[G.mode] || 0) + d; return; }
  const g = step > 0 && step < 1 ? step : 0;
  cur.clock += g;
  cur.time[G.map?.isTown ? 'town' : G.inCombat ? 'combat' : 'explore'] += g;
  // swift stride (ADR 0102): since when this leg knows it, seconds walked with it, and the walking time it saved
  const q = (cur.stride ||= { from: r1(cur.clock), t: 0, saved: 0 }), e = G.player.stride || 0;
  if (g && e > 0) { q.t += g * e; q.saved += g * (G.player.strideGain || 0); }
  if ((scanT -= d) <= 0) { scanT = RUNLOG.scan; scan(); }
}
function scan() {
  const c = cur, p = G.player, t = r1(c.clock), town = !!G.map?.isTown;
  // omens: which ones hold right now, and since when
  const tune = G.run.tune?.[tuneKey(RUN.tier, G.level)];
  const now = new Map((G.mods || []).map((id) => [id, id === G.modNew ? 'key' : tune?.om ? 'F7' : 'rolled']));
  if (p.boost) for (const [id, left] of Object.entries(p.boost)) if (left > 0 && !now.has(id)) now.set(id, 'fountain');
  for (const o of c.omens) if (o.to === undefined) { if (now.has(o.id) && (o.by === 'fountain') === (now.get(o.id) === 'fountain')) now.delete(o.id); else o.to = t; }
  for (const [id, by] of now) c.omens.push({ id, by, from: t });
  // F7 values, cheats and experiments
  const tj = tune ? JSON.stringify(tune) : '';
  if (tj !== (c.tunes.at(-1)?.values ?? '')) c.tunes.push({ t, values: tj });
  // the game was updated while this leg was running (a reload resumes the leg): from here on the depth plays with other
  // shipped values than `values` says
  const ship = JSON.stringify(TM.ship || {});
  if (ship !== (c.ship ?? JSON.stringify(c.values))) { c.ship = ship; if (!tune) c.notes.push({ t, what: `shipped values now ${ship}` }); }
  for (const [k, on] of [['god mode', G.god], ['cheat mark', G.run.cheat], ['scarce mana', scarceMana()]]) if (on && !c.notes.some((n) => n.what === k)) c.notes.push({ t, what: k });
  // level
  const last = c.levels.at(-1)?.lvl ?? c.start.lvl;
  if (p.lvl !== last) c.levels.push({ t, lvl: p.lvl, xp: Math.round(p.xp), picks: { ...p.picks } });
  if (town !== !!c.inTown) { c.inTown = town; if (town) c.townVisits++; }
  // life
  const k = p.hp / (p.stats.maxHp || 1);
  if (k < c.low.min) c.low.min = r2(Math.max(0, k));
  if (k < RUNLOG.low && !wasLow) { wasLow = true; c.low.dips++; } else if (k > RUNLOG.low + 0.15) wasLow = false;
  if (!town) for (const e of G.enemies) if (e.active && !e.dead && e._rlAwake === undefined) e._rlAwake = c.clock;
}

// ---------------------------------------------------------------- hooks in the game
export function rlHit(e, dmg, o) { // entities.js damageEnemy
  if (!live() || e.prop) return;
  const t = cur.clock;
  if (e._rlLast !== undefined && e._rlLast <= t) e._rlTtk += Math.min(RUNLOG.gap, t - e._rlLast); else e._rlTtk = 0;
  e._rlLast = t; e._rlAwake ??= t;
  dmg = Math.max(0, dmg + Math.min(0, e.hp)); // called after the hit: overkill does not count
  add(cur.dealt, 'total', dmg); add(cur.dealt.byTier, tierOf(e), dmg); add(cur.dealt.bySkill, o.by || o.skill || 'other', dmg);
}
export function rlKill(e) { // entities.js killEnemy
  if (!live()) return;
  const t = cur.clock;
  if (cur.kills.length >= RUNLOG.maxKills) { add(cur.counts, 'kills not listed'); return; }
  cur.kills.push([r1(t), baseName(e), e.type || '', tierOf(e), r2(e._rlTtk || 0), r1(t - (e._rlAwake ?? t)), Math.round(e.maxHp), e.named ? e.name : '', (e.affixes || []).join('+')].join('|'));
}
// who or what the next drops come from; forgotten at the next frame
export function rlSource(s) { src = s && typeof s === 'object' ? tierOf(s) : s; }
export function rlDrop(kind, item) { // entities.js spawnPickup, new drops only
  if (!live() || kind === 'key') return;
  if (kind !== 'item') { cur.orbs[kind]++; return; }
  let up = false; try { up = host.isUpgrade(item); } catch (e) { /* no hero yet */ }
  cur.drops.push([r1(cur.clock), src || (G.map?.isBoss ? 'boss' : 'other'), itemKey(item), item.il ?? '', dustValue(item), up ? 1 : 0].join('|'));
}
export function rlPicked(item) { if (live()) add(cur.picked, item.kind === 'gem' ? 'gems' : 'gear', stackCount(item)); }
export function rlOrb(kind) { if (live()) cur.orbs[`${kind}Taken`]++; }
export function rlCount(what, n = 1) { if (live()) add(cur.counts, what, n); }
export function rlHurt(s, dmg) { // entities.js damagePlayer
  if (!live()) return;
  const e = s?.e, who = e ? baseName(e) : s?.who || 'Unknown', what = `${who}: ${s?.what || 'Hit'}`;
  cur.taken.total += dmg; cur.taken.hits++;
  const w = (cur.taken.bySource[what] ||= { hits: 0, dmg: 0 }); w.hits++; w.dmg += dmg;
  add(cur.taken.byTier, e ? tierOf(e) : 'other', dmg);
  lastHurt = { by: what, tier: e ? tierOf(e) : null, named: e?.named ? e.name : null, dmg };
}
export function rlDust(n, from) { if (live() && n) add(cur.dustIn, from, n); }
export function rlSpend(n, on, item) { // town.js: fuse, refine, gamble; item = the gem that came of it
  if (!live()) return;
  add(cur.dustOut, on, n);
  cur.altar.push([r1(cur.clock), on, n, item ? itemKey(item) : ''].join('|'));
}
// items given up for dust, by hand at the altar or with the pet; call it before they leave the bag
export function rlGiven(items, dust, by) {
  if (!live()) return;
  rlDust(dust, by);
  for (const it of items) { const g = (cur.given[`${by}: ${it.kind === 'gem' ? 'gems' : 'gear'}`] ||= { n: 0, dust: 0 }); g.n += stackCount(it); g.dust += dustValue(it); }
}

// ---------------------------------------------------------------- the short version, computed once at the end
const avg = (a) => (a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : null);
const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return r2(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); };
export function killTable(rows, key) { // rows as in leg.kills; key: 'name' or 'tier'
  const g = {};
  for (const row of rows) {
    const [, name, type, tier, ttk, awake, life] = row.split('|');
    const o = (g[key === 'tier' ? tier : `${name} (${tier})`] ||= { type, tier, ttk: [], awake: [], life: [] });
    o.ttk.push(+ttk); o.awake.push(+awake); o.life.push(+life);
  }
  return Object.fromEntries(Object.entries(g).sort((a, b) => b[1].ttk.length - a[1].ttk.length).map(([k, o]) => [k, {
    ...(key === 'tier' ? {} : { type: o.type, tier: o.tier }), n: o.ttk.length, ttk: avg(o.ttk), ttkMedian: med(o.ttk), ttkMax: Math.max(...o.ttk), awake: avg(o.awake), life: Math.round(avg(o.life)),
  }]));
}
export function dropTable(rows) {
  const bySource = {}, byItem = {};
  for (const row of rows) {
    const [, from, item, , dust, up] = row.split('|');
    const gem = / \d+$/.test(item), o = (bySource[from] ||= { items: 0, gear: 0, gems: 0, legendary: 0, upgrades: 0, dust: 0 });
    o.items++; o[gem ? 'gems' : 'gear']++; if (item.startsWith('legendary')) o.legendary++; o.upgrades += +up; o.dust += +dust;
    byItem[item] = (byItem[item] || 0) + 1;
  }
  return { bySource, byItem };
}
function summarize(c) {
  const play = c.time.explore + c.time.combat;
  return {
    minutes: r1(play / 60), kills: c.kills.length, killsPerMinute: play ? r1(c.kills.length / play * 60) : 0,
    combatSecondsPerKill: c.kills.length ? r2(c.time.combat / c.kills.length) : null,
    byTier: killTable(c.kills, 'tier'), byName: killTable(c.kills, 'name'), drops: dropTable(c.drops),
  };
}
