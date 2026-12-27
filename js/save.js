// Run autosave: the current run lives in localStorage, so a page reload (for example when a new build
// of the game is published and the artifact page reloads) drops the player back where they were.
//
// What is kept (see ADR 0008):
//   - the hero, path, level, XP, picks, life, mana, gear, bag, magic dust and the run's counters
//   - the depth and the seed its layout was generated from. A depth is rebuilt from its seed, then the
//     changes are replayed on top: explored map, cleared and visited rooms, slain enemies (and the life
//     and spot of the living), chests, loot on the floor, the gate, broken crates and secret walls
//   - the town portal, and whether the hero stood in town
//   - the other depths the hero has walked (stairs up and down, ADR 0012): the same kind of record per depth
//     (seed, signature, changes), so walking back up finds a depth the way it was left
// If a newer build generates a different depth from the same seed (the dungeon code changed), the layout
// signature no longer matches: the hero keeps everything they carry and starts that depth afresh.
// The Archon fight itself is not saved: on the boss depth the Archon starts over.
import { dropSlainUnique } from './uniques.js';
import { G } from './state.js';
import { keepLeg, endLeg } from './runlog.js';
import { RUN, MAX_LEVEL, bumpId, dustValue, isRanged, makeWeapon, mergeGemStacks, ensureJewelSocket } from './data.js';
import { syncGemLocks } from './pouch.js';
import { seenForSave, seenFromSave } from './seen.js';
import { computeStats, setHeroWeapons, spawnChest, spawnPickup } from './entities.js';
import { dropPlate, countsAsElite } from './elites.js';
import { shrineState, restoreShrines } from './shrines.js';
import { toast } from './ui.js';
import { DEV } from './dev.js';
import { retire } from './gpufree.js';
import { buildOf } from './trialmul.js';
import { gameAway } from './onegame.js';

// Save slots (ADR 0018): each slot holds exactly one run, overwritten as it goes, so several heroes can be on
// their way at once. Abandoning ends the slot's run and empties it, and so does the last victory, on Judgement; any other
// victory leaves the hero there, at the start of the next tier (keepWinner, ADR 0134).
// Depth checkpoints (ADR 0086, Chris 2026-12-21): every time the hero arrives on a depth, the run is also kept as
// it stood right then (`seraphfall.slot.<n>.cp`). A death sends the run back to that checkpoint: the hero rises at
// the start of the depth with what they carried then, and everything won on the fatal depth since is lost.
// On the Archon's depth the checkpoint moves up once the hero stands before his gate, ready to open it (ADR 0133): whoever
// falls in that fight rises there, not at the depth's start.
// A Hardcore run (chosen at the start, G.run.hardcore) has no second chance: death empties the slot (permadeath).
export const SAVE = {
  key: 'seraphfall.run', // the single autosave before slots; moved into a slot on first load
  prefix: 'seraphfall.slot.', // + slot number
  slots: 4,       // how many runs can be kept at once
  slot: 1,        // the slot the current run saves to
  live: 'seraphfall.live', // sessionStorage: the slot being played in this tab, so a reload resumes it
  version: 1,     // bump when the format changes; add a step to MIGRATE for the old one
  every: 2,       // seconds between autosaves while playing
};
// ?nosave (or ?fresh) ignores and never writes the autosave, for testing
const OFF = typeof location !== 'undefined' && /[?&](nosave|fresh)\b/.test(location.search);
const slotKey = (n) => SAVE.prefix + n;
const cpKey = (n) => SAVE.prefix + n + '.cp'; // the slot's depth checkpoint (ADR 0086)

// migrations from older save versions: MIGRATE[n] turns a version-n save into version n + 1
const MIGRATE = {};

// ---------------------------------------------------------------- seeded randomness
// Depths are generated with Math.random. While a depth is built, Math.random is swapped for a seeded
// generator so the same seed gives the same layout, enemies, chests and omens.
// three.js draws from Math.random too (a UUID for every new geometry, material and texture), and how
// many of those it makes depends on what is cached already: a fresh page builds more than a page that
// has been playing. So calls coming from three.js get real randomness and leave the seeded stream alone.
let realRandom = null, savedLimit = 10;
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fromThree = () => /three[^/\s]*\.js/.test(new Error().stack || '');
export const newSeed = () => ((realRandom || Math.random)() * 4294967296) >>> 0;
export function seedRandom(seed) {
  if (!realRandom) { realRandom = Math.random; savedLimit = Error.stackTraceLimit; Error.stackTraceLimit = 3; }
  const next = mulberry32(seed >>> 0), real = realRandom;
  Math.random = () => (fromThree() ? real() : next());
}
export function unseedRandom() {
  if (realRandom) { Math.random = realRandom; realRandom = null; Error.stackTraceLimit = savedLimit; }
}

// ---------------------------------------------------------------- level signature
function hashBytes(a) {
  let h = 2166136261;
  for (let i = 0; i < a.length; i++) { h ^= a[i]; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// Call right after a depth is generated and populated: numbers its enemies (e.sid) so they can be
// found again after a rebuild, and records what the depth looked like when fresh.
export function tagLevel() {
  let n = 0;
  for (const e of G.enemies) if (!e.isBoss) e.sid = n++;
  G.levelSig = {
    grid: hashBytes(G.map.grid),
    foes: hashStr(G.enemies.filter((e) => !e.isBoss).map((e) => `${e.type}${e.named ? '*' : ''}`).join(',')),
    rooms: G.map.rooms.length,
    chests: G.chests.length,
    crates: G.built?.breakables?.length ?? 0,
    named: G.enemies.filter(countsAsElite).length, // optional named elites only (no Uber Elites)
  };
}

// ---------------------------------------------------------------- byte arrays <-> base64
function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64, len) {
  const s = atob(b64), out = new Uint8Array(len);
  for (let i = 0; i < Math.min(len, s.length); i++) out[i] = s.charCodeAt(i);
  return out;
}
const r2 = (v) => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- snapshot
// Only between depths (transition), during play and in the menus that pause it.
const SAVE_MODES = new Set(['play', 'inv', 'pause', 'levelup', 'altar', 'debug', 'codex', 'tools']);
function snapshot() {
  const p = G.player;
  if (!p || p.dead || !G.map || !G.levelSig) return null;
  const inTown = G.zone === 'town';
  const Z = inTown ? G.dungeonStash : G; // the dungeon depth (parked while the hero is in town)
  if (!Z || !Z.map || Z.map.isTown) return null;
  const map = Z.map;
  // saved in the middle of a roll over lava (ADR 0110): the hero wakes on the far bank, not in it
  const [lx, lz] = p.dodgeT > 0 && p.rollPath?.at(-1) || [p.pos.x, p.pos.z], pos = inTown ? Z.pos : { x: lx, z: lz };
  const { startTime, ...run } = G.run;
  run.elapsed = performance.now() - (startTime || performance.now());
  const depths = {};
  for (const [L, rec] of Object.entries(G.depths || {})) if (+L !== G.level) depths[L] = rec;
  return {
    v: SAVE.version, t: Date.now(),
    tier: RUN.tier, level: G.level, seed: G.levelSeed, sig: G.levelSig,
    deepest: G.deepest, fountain: [...(G.fountainUsed || [])], keyHeld: !!G.keyHeld, mods: G.mods || [], modNew: G.modNew || null,
    inTown, portal: G.portal && G.portal.level === G.level ? { x: r2(G.portal.x), z: r2(G.portal.z) } : null,
    reset: !!G.depthReset, build: G.levelBuild || null, depths,
    run,
    player: {
      path: p.path, hero: p.hero ?? null, hp: p.hp, mana: p.mana, lvl: p.lvl, xp: p.xp, levelUps: p.levelUps,
      picks: p.picks, eq: p.eq, bag: p.bag, gemLocks: p.gemLocks || [], seen: seenForSave(p), face: p.face, x: r2(pos.x), z: r2(pos.z),
    },
    depth: depthChanges(Z, map),
  };
}
// The Archon fell and there is a harder tier: the slot now holds this hero at the start of it (ADR 0134), so nothing
// that happens during the credits or on the win screen can lose them. `run`: what the new run starts with (main.js
// ascendedRun). The save has no seed and no signature, so resumeRun builds a fresh depth 1 and keeps the hero.
export function keepWinner(run) {
  if (G.lab || G.trial || OFF || gameAway()) return false;
  const p = G.player, dead = p.dead;
  try {
    p.dead = false; // felled in the same moment as the Archon: still the winner
    const s = snapshot();
    if (!s) throw new Error('no hero to keep');
    delete s.seed; delete s.mods; delete s.build; delete s.player.hp; delete s.player.mana; // rested: full life and mana
    Object.assign(s, { ascend: true, tier: RUN.tier + 1, level: 1, deepest: 1, sig: null, fountain: [], keyHeld: false, modNew: null, inTown: false, portal: null, reset: false, depths: {}, depth: {}, run });
    const json = JSON.stringify(s);
    clearSave(); // the won tier's checkpoint and depth starts go
    localStorage.setItem(slotKey(SAVE.slot), json);
    setLive(SAVE.slot);
    return true;
  } catch (e) { console.warn('[save] could not keep the winner', e); return false; } finally { p.dead = dead; }
}
// what changed on a depth since it was built from its seed (Z = G, or the dungeon parked while in town)
function depthChanges(Z, map) {
  const alive = Z.enemies.filter((e) => e.sid !== undefined && !e.dead);
  return {
    revealed: Z.revealed ? toB64(Z.revealed) : null,
    // bit 1 cleared, 2 visited, 4 cleansing (heaven), 8 woken
    rooms: map.rooms.map((r) => (r.cleared ? 1 : 0) | (r.visited ? 2 : 0) | (r.cleanseT !== undefined ? 4 : 0) | (r.activated ? 8 : 0)),
    doorsOpen: !!map.doorsOpen,
    foes: alive.map((e) => [e.sid, r2(e.pos.x), r2(e.pos.z), Math.round(e.hp), e.active ? 1 : 0]),
    named: alive.filter(countsAsElite).length,
    chests: Z.chests.map((c) => [c.room, r2(c.x), r2(c.z), c.open ? 1 : 0, ...(c.mimic ? [1, r2(c.foe ? c.foe.hp / c.foe.maxHp : c.hpK || 1)] : [])]), // a mimic: 1 and its share of life (ADR 0096)
    drops: Z.pickups.map((pk) => [pk.kind, r2(pk.x), r2(pk.z), pk.item ?? null]),
    crates: (Z.built?.breakables || []).map((b) => (b.broken ? 1 : 0)).join(''),
    cracks: (map.cracks || []).map((c) => (c.broken ? 1 : 0)).join(''),
    pillars: (map.pillars || []).map((p) => p.state | 0).join(''), // waypoint pillars: 0 unseen, 1 seen, 2 awake (ADR 0084)
    shrines: shrineState(Z.built), // spent shrines and springs (ADR 0085)
  };
}
// The record of the current depth, kept in G.depths when the hero takes the stairs (main.js). restoreDepth
// takes it like a save.
export function depthRecord() {
  if (!G.map || G.map.isTown || !G.levelSig) return null;
  return {
    seed: G.levelSeed, sig: G.levelSig, keyHeld: !!G.keyHeld, mods: G.mods || [], modNew: G.modNew || null, reset: !!G.depthReset, build: G.levelBuild || null,
    portal: G.portal && G.portal.level === G.level ? { x: r2(G.portal.x), z: r2(G.portal.z) } : null,
    depth: depthChanges(G, G.map),
  };
}

// said once per page, or it would come back every two seconds
let toldUnsaved = false;
function warnUnsaved(text) { if (!toldUnsaved && G.mode === 'play') { toldUnsaved = true; setTimeout(() => toast(text, 'warn'), 5000); } } // after the depth's own first messages
let lastSave = 0, suspended = false, cpWanted = false, cpFirst = false, cpGate = false;
export function saveNow() {
  if (gameAway()) return false; // the save belongs to the other window now (onegame.js, ADR 0129)
  if (G.lab || G.trial) return false; // the Balancing Lab's arena and a Depth Trial are never a run to save
  if (OFF || suspended || !(SAVE_MODES.has(G.mode) || G.mode === 'transition')) return false;
  try {
    const s = snapshot();
    if (!s) return false;
    const json = JSON.stringify(s);
    localStorage.setItem(slotKey(SAVE.slot), json); keepLeg(); // the run log's counts, same moment (runlog.js)
    if (cpWanted) { localStorage.setItem(cpKey(SAVE.slot), cpGate ? JSON.stringify({ ...s, gate: true }) : json); cpWanted = false; if (cpFirst) keepStart(s.level, json); }
    setLive(SAVE.slot);
    if (window.__noStorage) warnUnsaved('This browser blocks storage: your hero lives only until you close the page.');
    return true;
  } catch (e) {
    console.warn('[save] autosave failed', e);
    warnUnsaved('Your hero could not be saved: this browser’s storage is full or blocked.');
    return false;
  }
}
// The hero just arrived on a depth (main.js: a new run, the stairs, ascending): the next save is also the depth's
// checkpoint, the point a death sends the run back to (ADR 0086). Call it right before that saveNow.
// `first`: the hero sees this depth for the first time; dev mode then also keeps the snapshot as the depth's start.
// `gate`: the hero stands before the Archon's gate (ADR 0133).
export function markCheckpoint(first = false, gate = false) { if (!G.lab && !G.trial) { cpWanted = true; cpFirst = first; cpGate = gate; } }

// Dev mode keeps the start of every depth of the run, not only the latest (ADR 0087): `seraphfall.slot.<n>.cp.<depth>`.
// The playtest tools (runtools.js) go back to any of them.
const startKey = (n, L) => `${cpKey(n)}.${L}`;
function keepStart(L, json) {
  if (!DEV) return;
  try { localStorage.setItem(startKey(SAVE.slot, L), json); } catch (e) { console.warn('[save] depth start not kept', e); }
}
export function forgetStarts(slot = SAVE.slot) {
  try { for (let L = 1; L <= MAX_LEVEL; L++) localStorage.removeItem(startKey(slot, L)); } catch (e) { /* storage unavailable */ }
}
const parse = (k) => { try { const s = JSON.parse(localStorage.getItem(k) || 'null'); return s?.player && s.level && s.v === SAVE.version ? s : null; } catch (e) { return null; } };
// the depth in play restarts from the checkpoint a death would use; another depth from the start kept for it
function startOf(L) {
  const cp = parse(cpKey(SAVE.slot)), st = parse(startKey(SAVE.slot, L));
  const fit = (s) => (s && s.level === L && (s.tier || 0) === RUN.tier ? s : null);
  if (cp?.gate) return fit(st); // the checkpoint before the Archon's gate is not the start of his depth
  return L === G.level ? fit(cp) || fit(st) : fit(st) || fit(cp);
}
// the depths of this run that can be started again: [{ L, lvl, t }]
export function checkpointList() {
  const out = [];
  if (OFF || G.lab || G.trial) return out;
  for (let L = 1; L <= MAX_LEVEL; L++) { const s = startOf(L); if (s) out.push({ L, lvl: s.player.lvl, t: s.t }); }
  return out;
}
// what a hero sent back to a checkpoint keeps from the run as it is now: the time played, the depths' own values and
// the cheat mark. A depth whose values changed since it was built is built anew with them.
function carryRun(s) {
  s.run = s.run || {};
  if (G.run?.startTime) s.run.elapsed = performance.now() - G.run.startTime;
  s.run.deaths = G.run?.deaths || 0;
  if (G.run?.barks) s.run.barks = G.run.barks; // what he has said is said (barks.js)
  if (G.run?.tune) s.run.tune = G.run.tune;
  if (G.run?.cheat) s.run.cheat = true;
  const tier = s.tier || 0, want = buildOf(tier, s.level, s.run.tune), had = s.build || buildOf(tier, s.level);
  if (had.uq && !want.uq) want.uq = had.uq; // a drawn Unique stays with its depth
  // only the values count, not the marks of which omen pool the depth was drawn from (modifiers.js rolled)
  const values = (b) => JSON.stringify([b.pk, b.om ?? null, b.uq ?? null]);
  if (values(want) !== values(had)) { delete s.mods; delete s.build; }
  s.t = Date.now();
}
// put the start of depth L into the slot; resumeRun(slot, { rise: true }) then plays from there
export function rewindTo(L) {
  if (OFF || G.lab || G.trial) return false;
  const s = startOf(L); if (!s) return false;
  carryRun(s);
  // a start of the Archon's depth kept from before it had omens (ADR 0114): played again from there, it rolls them
  if (s.level === MAX_LEVEL && s.build && !s.build.d8 && !Array.isArray(s.build.om) && (s.depth?.rooms || []).filter((f) => f & 2).length <= 1) { s.build.d8 = 1; delete s.mods; if (s.sig) s.sig = { ...s.sig, foes: -1 }; } // -1: its foes are built anew, under the omens
  try {
    const json = JSON.stringify(s);
    localStorage.setItem(slotKey(SAVE.slot), json); localStorage.setItem(cpKey(SAVE.slot), json);
    cpWanted = false;
    return true;
  } catch (e) { console.warn('[save] could not go back', e); return false; }
}
export function hasCheckpoint(slot = SAVE.slot) {
  try { return !!localStorage.getItem(cpKey(slot)); } catch (e) { return false; }
}
// the depth the slot's checkpoint stands on, 0 when there is none
export function checkpointDepth(slot = SAVE.slot) {
  try { return JSON.parse(localStorage.getItem(cpKey(slot)) || 'null')?.level | 0; } catch (e) { return 0; }
}
// does the slot's checkpoint stand before the Archon's gate (ADR 0133)?
export function checkpointAtGate(slot = SAVE.slot) {
  try { return !!JSON.parse(localStorage.getItem(cpKey(slot)) || 'null')?.gate; } catch (e) { return false; }
}
// The hero fell. Hardcore: the run is over, the slot empties. Otherwise the slot's run becomes its checkpoint again
// (one more death on its record), so a reload can't skip the death either. Returns the depth the hero will rise
// on, or 0 when the run is over. Once per death (main.js and tickSave both call it).
export function onHeroDeath() {
  const p = G.player;
  if (!p || G.lab || G.trial) return 0;
  if (p.deathHandled !== undefined) return p.deathHandled;
  p.deathHandled = 0; endLeg('death');
  if (G.run?.hardcore || OFF) { clearSave(); return 0; }
  try {
    const s = JSON.parse(localStorage.getItem(cpKey(SAVE.slot)) || 'null');
    if (!s || !s.player) { clearSave(); return 0; } // no checkpoint to rise from (should not happen): the run ends
    carryRun(s); // the time played stays played
    s.run.deaths++;
    const json = JSON.stringify(s);
    localStorage.setItem(slotKey(SAVE.slot), json);
    localStorage.setItem(cpKey(SAVE.slot), json);
    p.deathHandled = s.level | 0;
  } catch (e) { console.warn('[save] could not restore the checkpoint', e); clearSave(); }
  return p.deathHandled;
}
export function tickSave() {
  if (G.lab || G.trial) return; // a hero falling in the Balancing Lab or a Depth Trial must not end the run in the save slot
  if (G.player?.dead && G.mode === 'play') { onHeroDeath(); return; } // no reloading out of a death
  if (!SAVE_MODES.has(G.mode)) return;
  // wall-clock time: the game's dt is capped per frame and would stretch the interval on slow frames
  const now = performance.now();
  if (now - lastSave >= SAVE.every * 1000) { lastSave = now; saveNow(); }
}
// end a slot's run (death, victory, abandon): the slot is empty again
export function clearSave(slot = SAVE.slot) {
  try { localStorage.removeItem(slotKey(slot)); localStorage.removeItem(cpKey(slot)); } catch (e) { /* storage unavailable */ }
  forgetStarts(slot);
  if (slot === SAVE.slot) cpWanted = false;
  if (slot === SAVE.slot) setLive(null);
}
// hold autosaves while a run is being rebuilt from a save
export function suspendSave(on) { suspended = on; }

// the save in a slot (default: the current one), migrated to the current version; null when there is none
// or it can't be read
export function loadSave(slot = SAVE.slot) {
  if (OFF) return null;
  let s;
  try { s = JSON.parse(localStorage.getItem(slotKey(slot)) || 'null'); } catch (e) { return null; }
  if (!s || typeof s !== 'object' || !s.player || !s.level) return null;
  while (s.v < SAVE.version && MIGRATE[s.v]) s = MIGRATE[s.v](s);
  if (s.v !== SAVE.version) { console.warn('[save] unknown save version', s.v); return null; }
  return s;
}

// ---------------------------------------------------------------- restore
// the hero's own state onto a freshly created player of the same path
const oldStash = (sp) => (Array.isArray(sp?.stash) ? sp.stash.filter(Boolean) : []);
export function restorePlayer(p, sp) {
  for (const k of ['lvl', 'xp', 'levelUps', 'face']) if (typeof sp[k] === 'number') p[k] = sp[k];
  if (sp.picks) Object.assign(p.picks, sp.picks);
  if (sp.eq) for (const k of Object.keys(p.eq)) if (k in sp.eq) p.eq[k] = sp.eq[k];
  if (!p.eq.main || !p.eq.off) throw new Error('save has no weapons');
  // Hunters saved before the quiver (2026-12-19): the bow moves to the weapon hand, the blade into the bag,
  // and the hero gets a fresh quiver
  if (p.path === 'bow' && !isRanged(p.eq.main.kind)) {
    const blade = p.eq.main, bow = p.eq.off.kind === 'bow' ? p.eq.off : makeWeapon('bow', 1, { roll: 1, name: 'Worn Shortbow' });
    p.eq.main = bow; p.eq.off = makeWeapon('quiver', Math.max(1, bow.il || 1), { roll: 1, name: 'Frayed Quiver' });
    if (Array.isArray(sp.bag)) sp.bag.push(blade);
  }
  // Blades saved before the shield (ADR 0013): the bow sidearm goes into the bag, a fresh shield on the arm
  if (p.path === 'sword' && p.eq.off.kind !== 'shield') {
    const old = p.eq.off;
    p.eq.off = makeWeapon('shield', Math.max(1, old.il || 1), { roll: 1, name: 'Battered Buckler' });
    if (Array.isArray(sp.bag)) sp.bag.push(old);
  }
  // gem pouch (ADR 0031): one stack per kind and tier; locks per pouch cell (older saves: stack locks move there)
  // gear the companion left at the altar in older saves is dust now (restoreRun, ADR 0099); gems in it go to the pouch
  if (Array.isArray(sp.bag)) p.bag = mergeGemStacks([...sp.bag, ...oldStash(sp).flatMap((it) => (it.gems || []).filter(Boolean))]);
  p.gemLocks = Array.isArray(sp.gemLocks) ? sp.gemLocks.filter((k) => typeof k === 'string') : [];
  p.seen = seenFromSave(sp.seen); // "+N since you last looked" (ADR 0068)
  syncGemLocks();
  // rings and amulets saved before their socket (ADR 0077) get it now
  Object.values(p.eq).forEach(ensureJewelSocket); p.bag.forEach(ensureJewelSocket);
  // item ids must stay unique: new loot continues after the highest saved id
  let top = 0;
  const seen = (it) => { if (it && typeof it.id === 'number') top = Math.max(top, it.id); };
  Object.values(p.eq).forEach(seen); p.bag.forEach(seen);
  bumpId(top);
  computeStats();
  setHeroWeapons();
  p.hp = Math.max(1, Math.min(p.stats.maxHp, sp.hp ?? p.stats.maxHp));
  p.mana = Math.max(0, Math.min(p.stats.maxMana, sp.mana ?? p.stats.maxMana));
}

const sameSig = (a, b) => !!a && !!b && ['grid', 'foes', 'rooms', 'chests', 'crates'].every((k) => a[k] === b[k]);

// Replay a saved depth's changes onto the freshly rebuilt depth (call right after loadLevel with the
// saved seed). Returns true when the depth matched and everything was restored, false when the depth
// was rebuilt differently by this build and starts fresh.
export function restoreDepth(s) {
  const d = s.depth || {}, map = G.map;
  if (!sameSig(s.sig, G.levelSig)) return false;
  // explored map
  if (d.revealed && G.revealed) G.revealed.set(fromB64(d.revealed, G.revealed.length));
  // rooms
  (d.rooms || []).forEach((f, i) => {
    const r = map.rooms[i]; if (!r) return;
    r.cleared = !!(f & 1); r.visited = !!(f & 2); r.activated = !!(f & 8);
    if (f & 4) r.cleanseT = 99;
  });
  // enemies: the slain are gone, the living keep their life and spot
  const alive = new Map((d.foes || []).map((f) => [f[0], f]));
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.sid === undefined) continue;
    const f = alive.get(e.sid);
    if (!f) {
      e.dead = true;
      G.levelGroup.remove(e.model.group); retire(e.model.group);
      if (e.bar) G.levelGroup.remove(e.bar);
      dropPlate(e);
      G.enemies.splice(i, 1);
      const room = map.rooms[e.room];
      if (room) room.enemies = room.enemies.filter((x) => x !== e);
      continue;
    }
    e.pos.x = f[1]; e.pos.z = f[2]; e.model.group.position.copy(e.pos);
    e.hp = Math.max(1, Math.min(e.maxHp, f[3]));
    if (f[4]) e.active = true;
  }
  // the gate
  if (d.doorsOpen) {
    map.doorsOpen = true;
    for (const door of G.doors) { door.open = 1; door.group.position.y = -1.6; }
  }
  // waypoint pillars already seen or awake (elite pillars also wake by themselves once their elite is gone)
  [...(d.pillars || '')].forEach((c, i) => { const p = map.pillars?.[i]; if (p) p.state = Math.max(p.state | 0, +c || 0); });
  // crates and barrels already smashed
  const br = G.built?.breakables || [];
  [...(d.crates || '')].forEach((c, i) => { const b = br[i]; if (c === '1' && b && !b.broken) { b.broken = true; b.mesh.parent?.remove(b.mesh); } });
  // secret walls already broken open
  [...(d.cracks || '')].forEach((c, i) => {
    const k = map.cracks?.[i]; if (c !== '1' || !k || k.broken) return;
    k.broken = true;
    for (const [x, y] of k.tiles) { const j = y * map.W + x; map.grid[j] = 1; map.roomId[j] = k.room; map.crackSet?.delete(j); }
    if (k.group) G.levelGroup.remove(k.group);
  });
  restoreShrines(d.shrines); // spent shrines and springs (ADR 0085)
  // chests (they appear when a room is cleared, so all of them come from the save)
  for (const c of G.chests) G.levelGroup.remove(c.g);
  G.chests = [];
  for (const [room, x, z, open, mimic, hpK] of d.chests || []) {
    const r = map.rooms[room] || { cx: x, cy: z, id: room };
    spawnChest({ cx: r.cx, cy: r.cy, id: room }, !!mimic); // an awake mimic is back in its disguise, as wounded as it was
    const c = G.chests.at(-1);
    c.x = x; c.z = z; c.g.position.set(x, 0, z); c.t = 1;
    if (mimic) c.hpK = hpK;
    if (open) { c.open = true; c.ot = 1; c.lid.rotation[c.openAxis] = c.openTo; }
  }
  // loot on the floor
  for (const pk of G.pickups) G.levelGroup.remove(pk.mesh);
  G.pickups = [];
  for (const [kind, x, z, item] of d.drops || []) {
    if (kind === 'item' && !item) continue;
    const pk = spawnPickup(kind, x, z, item || undefined, true);
    pk.x = x; pk.z = z; pk.mesh.position.set(x, pk.y0, z);
    pk.landed = true; pk.bounced = true; pk.h = 0; pk.t0 = 0; pk.t = 1;
  }
  G.keyHeld = !!s.keyHeld;
  return true;
}

// run counters after a restore. An exact depth keeps them as saved; a rebuilt depth swaps the saved
// depth's named elites for the new depth's ones (the top-level gate counts them).
export function restoreRun(s, exact) {
  const run = { ...s.run };
  run.startTime = performance.now() - (run.elapsed || 0);
  delete run.elapsed;
  // saves from before Uber Elites left the count (2026-12-20): take the two of every depth reached back out
  // (depth 8 is the boss arena and has none). Uber Elites still alive here were counted but not slain.
  if (!run.uberFree) {
    const k = Math.max(1, Math.min(s.deepest || s.level || 1, 7));
    const aliveHere = exact ? G.enemies.filter((e) => e.uber && !e.dead).length : 0;
    run.eliteTotal = Math.max(0, (run.eliteTotal || 0) - 2 * k);
    run.elites = Math.max(0, Math.min(run.eliteTotal, (run.elites || 0) - 2 * (exact ? k : k - 1) + aliveHere));
    run.uberFree = true;
  }
  if (!exact) {
    const before = s.sig?.named ?? 0, slainHere = before - (s.depth?.named ?? before);
    run.eliteTotal = Math.max(0, (run.eliteTotal || 0) - before + (G.levelSig?.named ?? 0));
    run.elites = Math.max(0, (run.elites || 0) - slainHere);
  }
  // saves from before ADR 0099: what waited at the altar is sacrificed now
  const waiting = oldStash(s.player), dust = waiting.reduce((n, it) => n + dustValue(it), 0);
  run.dust = (run.dust || 0) + dust;
  if (waiting.length) setTimeout(() => toast(`The altar took the ${waiting.length} item${waiting.length > 1 ? 's' : ''} your companion had brought: +${dust} magic dust`, 'gold'), 1200);
  G.run = run;
  dropSlainUnique();
}

// ---------------------------------------------------------------- slots
// the run in every slot, for the title and slot screens: { slot, s } with s null for an empty slot, or for one whose
// run this build can't read (then bytes > 0): that run is kept until the player abandons it
export function listSlots() {
  const out = [];
  for (let n = 1; n <= SAVE.slots; n++) out.push({ slot: n, s: loadSave(n), bytes: slotBytes(n) });
  return out;
}
export function slotBytes(n) {
  try { return (localStorage.getItem(slotKey(n)) || '').length; } catch (e) { return 0; }
}
// the slot played last (for Continue), or 0 when every slot is empty
export function latestSlot() {
  let best = 0, t = -1;
  for (const { slot, s } of listSlots()) if (s && (s.t || 0) > t) { best = slot; t = s.t || 0; }
  return best;
}
export const firstEmptySlot = () => listSlots().find((x) => !x.s && !x.bytes)?.slot ?? 0;
export function useSlot(n) { SAVE.slot = Math.max(1, Math.min(SAVE.slots, n | 0)); }

// The slot this tab is playing, kept in sessionStorage: a reload (a new build was published) resumes it
// straight away, while a fresh visit lands on the title screen with Continue.
function setLive(n) {
  try { if (n) sessionStorage.setItem(SAVE.live, String(n)); else sessionStorage.removeItem(SAVE.live); } catch (e) { /* no session storage */ }
}
export function liveSlot() {
  if (OFF) return 0;
  try { const n = +(sessionStorage.getItem(SAVE.live) || 0); return n >= 1 && n <= SAVE.slots && loadSave(n) ? n : 0; } catch (e) { return 0; }
}
export const leaveSlot = () => setLive(null); // back to the title: the run stays saved, a reload shows the title

// The single autosave from before slots moves into the first empty slot, and keeps resuming on this reload.
(function migrateLegacy() {
  if (OFF || typeof localStorage === 'undefined') return;
  try {
    const old = localStorage.getItem(SAVE.key);
    if (!old) return;
    const n = firstEmptySlot();
    if (n) { localStorage.setItem(slotKey(n), old); setLive(n); }
    localStorage.removeItem(SAVE.key);
  } catch (e) { /* storage unavailable */ }
})();

if (typeof window !== 'undefined') window.__save = { now: saveNow, checkpoint: markCheckpoint, hasCp: hasCheckpoint, cpDepth: checkpointDepth, cpGate: checkpointAtGate, load: loadSave, clear: clearSave, slots: listSlots, latest: latestSlot, use: useSlot, SAVE };
