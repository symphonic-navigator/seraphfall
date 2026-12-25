// Fight recorder (ADR 0048): records what happens in real play, fight by fight, so that Claude can read it
// later ("I just had a fight, look at it"). In dev mode it is on by default (Chris 2026-12-20: "record every
// fight"); F6 or the debug menu switches it off and on. Every saved fight gets a running number, shown in the HUD
// with its local time ("Last combat #527 · 14:32"), so Chris can say "look at #527".
//
// It reuses the Balancing Lab's combat log hooks (combatlog.js: logHit / logHurt / logCast / logEvent), which the
// game already calls wherever something happens in a fight. While recording, CL.on stays true during play and this
// module drains CL.events every frame into the fight in progress.
//
// A fight starts with the first hit, hurt, avoided hit or enemy attack, and ends after FIGHTREC.quiet seconds
// without any of those, when the hero dies, or when the depth changes. A boss test is one fight from the first blow to
// its end, however long the pauses. A finished fight is saved:
//   1. to the artifact's database (claude.ai artifact capability `db`), collection `fightlogs`, one document per
//      fight (long fights are split into parts: `<id>`, `<id>-p2` ...). Claude reads them with db_query / db_get;
//   2. to localStorage (`seraphfall.fightlogs`, the last FIGHTREC.keepLocal fights) as a fallback, and
//   3. to `window.__rec` (last(), list(), download()) for the console.
import { G } from './state.js';
import { CL, foeId, logEvent } from './combatlog.js';
import { In } from './input.js';
import { DEV } from './dev.js';
import { toast } from './ui.js';
import { heroSheet } from './lab.js';
import { RUN, DIFFICULTIES } from './data.js';
import { modSummary } from './modifiers.js';
import { runExperiment } from './tuning.js';
import { TM } from './trialmul.js';
import { perfTick } from './perf.js';
import { scarceMana } from './scarcemana.js';

export const FIGHTREC = {
  format: 'seraphfall-fightlog',
  version: 1,
  quiet: 6,          // seconds without combat that end a fight
  minEvents: 3,      // fights with fewer combat events are dropped (a single stray arrow)
  tick: 1,           // seconds between hp / mana / foes snapshots
  near: 16,          // foes within this distance appear in ticks
  preroll: 3,        // seconds of casts kept from before the fight started (a buff, a trap set up)
  partBytes: 200000, // a db document holds at most 256 KiB
  keepLocal: 12,     // fights kept in localStorage
  collection: 'fightlogs',
};

const KEY = 'seraphfall.fightrec', LOCAL = 'seraphfall.fightlogs', NUM = 'seraphfall.fightno';
const COMBAT = new Set(['hit', 'hurt', 'avoid', 'attack']);
const PRESSED = ['attack', 'bow', 'dodge', 'spell', 'heal'];
const r2 = (v) => Math.round(v * 100) / 100;

let on = false;
let fight = null;     // the fight in progress
let pre = [];         // recent casts before a fight
let saved = 0;        // fights saved this session
let lastSaved = null; // the last finished fight (the whole log)
let tickT = 0;
let wasPressed = {};
let status = 'local'; // 'db' once a save reached the database, 'local' otherwise, 'error' after a failed save
let dbP = null;
let lastNo = 0;       // the highest fight number seen (this browser or the database)
try { lastNo = +localStorage.getItem(NUM) || 0; } catch (e) { /* storage unavailable */ }

export const recOn = () => on;
export const recStatus = () => ({ on, saved, status, fight: !!fight });

// the artifact database, or null (no claude runtime: local file, signed out, capability not declared)
function database() {
  if (!dbP) dbP = (async () => { try { return (await window.claude?.use?.('db')) || null; } catch (e) { return null; } })();
  return dbP;
}

// the next number continues after the highest one in the database too (another browser may have recorded)
let synced = false;
async function syncNumber() {
  if (synced) return;
  synced = true;
  const db = await database();
  if (!db) return;
  try {
    const q = await db.collection(FIGHTREC.collection).orderBy('no', 'desc').limit(1).get();
    const top = q.docs[0]?.data()?.no;
    if (top > lastNo) { lastNo = top; try { localStorage.setItem(NUM, String(lastNo)); } catch (e) { /* storage unavailable */ } }
  } catch (e) { synced = false; }
}
function nextNumber() {
  lastNo++;
  try { localStorage.setItem(NUM, String(lastNo)); } catch (e) { /* storage unavailable */ }
  return lastNo;
}
const clockTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function initFightRec() {
  let stored = '1';
  try { stored = localStorage.getItem(KEY) ?? '1'; } catch (e) { /* storage unavailable */ }
  if (DEV && stored === '1') setRec(true, true);
  addEventListener('keydown', (e) => {
    if (!DEV || e.code !== 'F6' || !e.shiftKey) return; // Shift+F6: a bare F6 sat next to F7 (trial settings) and switched it off by mistake
    e.preventDefault(); setRec(!on);
  });
  window.__rec = {
    on: (v = true) => setRec(v), status: recStatus, last: () => lastSaved, list: localFights, download, end: () => endFight('manual'),
  };
}

export function setRec(v, quiet = false) {
  if (!v && fight) endFight('stopped');
  on = !!v;
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable */ }
  if (on) syncNumber(); // ask early, the namespace can take a while
  else if (!G.lab) { CL.on = false; CL.events = []; }
  badge();
  if (!quiet) toast(on ? 'Fight recorder ON: fights are saved for Claude' : 'Fight recorder off', on ? 'gold' : '');
  return on;
}

// ---- per frame, from main.js updatePlay (after the world has moved)
export function tickFightRec(dt) {
  if (!on) return;
  if (G.lab) { if (fight) endFight('lab'); return; } // the Balancing Lab owns the combat log while it runs
  const p = G.player;
  if (!p || !G.map) return;
  CL.on = true; CL.clock = () => G.time; CL.onNewFoe = (e) => { if (fight) fight.foes[foeId(e)] ??= describeFoe(e); };
  if (fight && fight.depth !== G.level) { endFight('left depth'); }
  const evs = CL.events; CL.events = [];
  for (const ev of evs) take(ev);
  if (!fight) { pre = pre.filter((ev) => G.time - ev.t <= FIGHTREC.preroll); return; }
  // workload: new presses of the action buttons
  for (const k of PRESSED) { const d = !!In.pressed[k]; if (d && !wasPressed[k]) fight.actions++; wasPressed[k] = d; }
  if ((tickT -= dt) <= 0) { tickT = FIGHTREC.tick; snapshot(); }
  if (p.dead) return endFight('death');
  if (!G.trial?.boss && G.time - fight.lastCombat >= FIGHTREC.quiet) endFight(G.enemies.some((e) => !e.dead && near(e)) ? 'quiet' : 'cleared');
}

function take(ev) {
  if (!fight) {
    if (!COMBAT.has(ev.k)) { if (ev.k === 'cast') pre.push(ev); return; }
    startFight(ev.t);
  }
  if (COMBAT.has(ev.k)) fight.lastCombat = ev.t;
  if (ev.k === 'hit' || ev.k === 'hurt' || ev.k === 'avoid') fight.combat++;
  if (ev.to) fight.foes[ev.to] ??= describeById(ev.to);
  if (ev.from) fight.foes[ev.from] ??= describeById(ev.from);
  if (ev.k === 'attack' && ev.id) fight.foes[ev.id] ??= describeById(ev.id);
  fight.events.push({ ...ev, t: r2(ev.t - fight.t0) });
}

const near = (e) => { const p = G.player.pos; return Math.hypot(e.pos.x - p.x, e.pos.z - p.z) <= FIGHTREC.near; };

function describeFoe(e) {
  const p = G.player.pos;
  return {
    id: foeId(e), name: e.name, type: e.type, skin: e.skin || G.biome?.id || null, elite: e.affixes ? e.affixes.slice() : null,
    boss: !!e.isBoss, keybearer: !!e.elite && !e.mimic, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp), dmg: r2(e.dmg), speed: r2(e.speed),
    dist: r2(Math.hypot(e.pos.x - p.x, e.pos.z - p.z)),
  };
}
function describeById(id) {
  const e = G.enemies.find((o) => o.labId === id) || (G.boss?.labId === id ? G.boss : null);
  return e ? describeFoe(e) : { id };
}

function startFight(t) {
  const p = G.player, tier = DIFFICULTIES[RUN.tier];
  fight = {
    t0: t, lastCombat: t, at: new Date().toISOString(), depth: G.level, bossName: G.trial?.bossName || null, combat: 0, actions: 0, foes: {}, events: [],
    context: {
      depth: G.level, biome: G.biome?.id || null, tier: tier?.name || RUN.tier, omens: modSummary() || null,
      experiment: runExperiment()?.name || null, trial: TM.tag ? { ...TM.tag, mults: { ...TM.tag.mults } } : null, tuned: (!G.trial && !G.lab && G.run?.tune?.[`${RUN.tier}:${G.level}`]) || null, god: !!G.god, ...(scarceMana() ? { scarceMana: true } : {}), room: G.map?.isTown ? 'town' : G.map?.isBoss ? 'boss' : null,
    },
    hero0: heroSheet(p),
  };
  for (const ev of pre) fight.events.push({ ...ev, t: r2(ev.t - t), pre: true });
  pre = [];
  for (const e of G.enemies) if (!e.dead && near(e)) fight.foes[foeId(e)] ??= describeFoe(e);
  wasPressed = {}; tickT = 0; perfTick(); // the frame cost of the fight only
  logEvent({ k: 'start', hp: Math.round(p.hp), mana: Math.round(p.mana) });
  badge();
}

function snapshot() {
  const p = G.player, foes = {};
  let nearest = null;
  for (const e of G.enemies) {
    if (e.dead || !near(e)) continue;
    foes[foeId(e)] = Math.round(e.hp);
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    if (nearest === null || d < nearest) nearest = d;
  }
  fight.events.push({ t: r2(G.time - fight.t0), k: 'tick', hp: Math.round(p.hp), mana: Math.round(p.mana), near: nearest === null ? null : r2(nearest), foes, perf: perfTick() });
}

// who did what to whom (the same shape as the Lab's result, where it makes sense)
function summarize(f, outcome) {
  const p = G.player, foes = {}, skills = {}, casts = {}, hurtBy = {};
  const foe = (id) => (foes[id] ??= { dealt: 0, hits: 0, taken: 0, hitsTaken: 0, avoided: 0, killedAt: null });
  let dealt = 0, taken = 0, avoided = 0, blocked = 0, parried = 0, healed = 0, omenDealt = 0;
  for (const e of f.events) {
    if (e.pre) { if (e.k === 'cast') casts[e.skill] = (casts[e.skill] || 0) + 1; continue; }
    if (e.k === 'hit') {
      const o = foe(e.to);
      if (e.by === 'hero') { o.taken += e.dmg; o.hitsTaken++; dealt += e.dmg; const s = (skills[e.skill] ??= { hits: 0, dmg: 0 }); s.hits++; s.dmg = Math.round(s.dmg + e.dmg); }
      else { omenDealt += e.dmg; o.taken += e.dmg; }
    } else if (e.k === 'hurt') {
      taken += e.dmg; if (e.blocked) blocked++; if (e.parry) parried++;
      const w = (hurtBy[`${e.who}: ${e.what}`] ??= { hits: 0, dmg: 0 }); w.hits++; w.dmg = Math.round(w.dmg + e.dmg);
      if (e.from) { const o = foe(e.from); o.dealt += e.dmg; o.hits++; }
    } else if (e.k === 'avoid') { avoided++; if (e.from) foe(e.from).avoided++; }
    else if (e.k === 'kill') { if (e.id) foe(e.id).killedAt = e.t; }
    else if (e.k === 'cast') { casts[e.skill] = (casts[e.skill] || 0) + 1; if (e.amt && e.skill !== 'orb-mana') healed += e.amt; }
  }
  for (const o of Object.values(foes)) { o.dealt = Math.round(o.dealt); o.taken = Math.round(o.taken); }
  const time = r2(Math.max(0.01, f.lastCombat - f.t0));
  const kills = Object.values(foes).filter((o) => o.killedAt !== null).length;
  return {
    outcome, time, hp: Math.round(p.hp), maxHp: p.stats.maxHp, mana: Math.round(p.mana), maxMana: p.stats.maxMana,
    kills, foes: Object.keys(f.foes).length, dealt: Math.round(dealt), taken: Math.round(taken), omenDealt: Math.round(omenDealt),
    healed: Math.round(healed), dps: r2(dealt / time), dtps: r2(taken / time), avoided, blocked, parried,
    kpm: r2(kills / time * 60), actions: f.actions, apm: r2(f.actions / time * 60),
    casts, skills, hurtBy, byFoe: foes,
  };
}

// play stops now (the result screen of a trial): save the fight in progress with everything logged so far
export function flushFightRec(outcome) {
  if (!on || G.lab || !fight) return;
  const evs = CL.events; CL.events = [];
  for (const ev of evs) take(ev);
  endFight(outcome === 'died' ? 'death' : outcome === 'given up' ? outcome : 'cleared');
}

// a boss fight is named boss-date-time (local), e.g. warden-halter-2026-12-25-18-31-10, so that many tries in a row can
// be told apart; the running number stays inside the log
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const two = (n) => String(n).padStart(2, '0');
const localStamp = (iso) => { const d = new Date(iso); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join('-'); };
const bossName = (f) => f.bossName || Object.values(f.foes).find((q) => q.name && (q.type === 'unique' || q.boss))?.name || null;

export function endFight(outcome) {
  const f = fight;
  if (!f) return null;
  fight = null; badge();
  if (f.combat < FIGHTREC.minEvents) return null;
  const p = G.player;
  if (scarceMana(p.path) !== !!f.context.scarceMana) f.context.scarceManaSwitched = true; // turned on or off during the fight
  f.no = nextNumber();
  const boss = bossName(f);
  f.id = boss ? `${slug(boss)}-${localStamp(f.at)}` : `${String(f.no).padStart(4, '0')}-${f.at.replace(/[-:]/g, '').replace(/\..*/, '')}`;
  f.events.push({ t: r2(G.time - f.t0), k: 'end', outcome, hp: Math.round(p.hp), mana: Math.round(p.mana) });
  const log = {
    format: FIGHTREC.format, version: FIGHTREC.version, no: f.no, id: f.id, ...(boss ? { boss } : {}), at: f.at, ended: new Date().toISOString(), ...f.context,
    path: p.path, hero: p.hero, lvl: p.lvl,
    result: summarize(f, outcome), heroSheet: f.hero0, foes: Object.values(f.foes), events: f.events,
  };
  lastSaved = log; saved++;
  keepLocal(log);
  save(log);
  const r = log.result;
  toast(`${boss ? log.id : `Combat #${log.no}`} recorded (${clockTime(log.at)}): ${r.time} s, ${r.kills} kills, ${r.taken} damage taken`, 'gold');
  return log;
}

// one or more database documents (each well below the 256 KiB cap)
function parts(log) {
  const head = { ...log, events: [] };
  const docs = [];
  let cur = head, size = JSON.stringify(head).length;
  for (const ev of log.events) {
    const n = JSON.stringify(ev).length + 1;
    if (size + n > FIGHTREC.partBytes) {
      docs.push(cur);
      cur = { format: log.format, version: log.version, no: log.no, id: `${log.id}-p${docs.length + 1}`, fight: log.id, at: log.at, part: docs.length + 1, events: [] };
      size = JSON.stringify(cur).length;
    }
    cur.events.push(ev); size += n;
  }
  docs.push(cur);
  head.parts = docs.length; head.fight = log.id; head.part = 1;
  return docs;
}

let queue = Promise.resolve();
function save(log) {
  queue = queue.then(async () => {
    const db = await database();
    if (!db) { status = 'local'; badge(); return; }
    try {
      for (const d of parts(log)) await db.collection(FIGHTREC.collection).doc(d.id).set(d);
      status = 'db';
    } catch (e) {
      status = 'error';
      console.warn('fight recorder: database save failed', e?.code || e, e?.message || '');
      toast(`Fight log kept only in this browser (${e?.code || 'save failed'})`);
    }
    badge();
  });
  return queue;
}

function keepLocal(log) {
  try {
    const list = localFights();
    list.unshift(log);
    while (list.length > FIGHTREC.keepLocal || (list.length > 1 && JSON.stringify(list).length > 2e6)) list.pop();
    localStorage.setItem(LOCAL, JSON.stringify(list));
  } catch (e) { /* storage full or unavailable */ }
}
function localFights() {
  try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch (e) { return []; }
}

// the last fight (or all local ones) as a .json file
export function download(all = false) {
  const data = all ? localFights() : lastSaved || localFights()[0];
  if (!data) { toast('No fight recorded yet'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = all ? 'seraphfall-fights.json' : `seraphfall-fight-${data.id}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// the small red REC badge in the HUD
function badge() {
  let el = document.getElementById('recBadge');
  if (!el) {
    el = document.createElement('div'); el.id = 'recBadge';
    el.style.cssText = 'position:fixed;right:12px;top:214px;z-index:30;font:700 12px system-ui,sans-serif;color:#ff6b6b;background:#0009;padding:3px 9px;border-radius:10px;pointer-events:none;display:none';
    document.body.appendChild(el);
  }
  el.style.display = on && DEV ? 'block' : 'none';
  const where = status === 'db' ? 'saved for Claude' : status === 'error' ? 'db save failed' : 'local only';
  const last = lastSaved ? `Last combat #${lastSaved.no} · ${clockTime(lastSaved.at)}` : 'no combat yet';
  el.textContent = `● REC${fight ? ' · fighting…' : ''} · ${last}${saved ? ` · ${where}` : ''}`;
}
