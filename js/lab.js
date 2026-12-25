// The Balancing Lab (ADR 0035): set up one fight exactly, play it or let the bot play it, and get a combat log.
//
//   Character  a hero: path, look, level, level-up picks, every piece of gear with its gems, life and mana
//   Situation  an arena (size, biome, pillars), the depth and difficulty the foes fight at, omens, and every
//              enemy placed by hand: type, skin, elite affixes (or an elite template), keybearer, multipliers
//   Elite      a saved set of affixes (and optionally a creature and a name) to put on any placed enemy
//   Experiment a saved set of tuning changes (js/tuning.js, ADR 0037): "Blade power x1.2, cleave cost x0.8".
//              A character can carry one (an experimental build); a fight can also bring its own, so one
//              character can be compared with and without it. The game as it ships is never changed.
//
// The three are kept apart in a library (localStorage, exportable as JSON) so one situation can be fought by
// any character. A fight runs at a fixed step of 1/60 s from a seed: the same character, situation, seed and
// inputs give the same fight, so a balance change can be measured by re-running a saved fight and comparing
// its log with an earlier one. The fight runs the real game code (entities.js, elites.js, modifiers.js ...);
// only the depth around it is replaced by the arena.
//
// Who fights: the player (inputs are recorded, so the fight can be replayed), or the bot (a simple scripted
// hero with three skill levels), in real time to watch or headless as fast as the machine allows.
// window.__lab is the programmatic interface; tools/lab/run.mjs drives it from Playwright.
import { G } from './state.js';
import {
  BIOMES, ENEMIES, SKINS, PATHS, HEROES, HERO_ORDER, LEVEL_CHOICES, WEAPONS, SLOT_KINDS, GEMS, GEM_TIERS, DIFFICULTIES, RUN,
  MAX_CHAR_LEVEL, MAX_LEVEL, XP_TABLE, LOOT_CAP, PLAYER, SCHOOL_NAME, MAX_GEM_TIER, makeWeapon, makeArmor, nextId, legendaryName, pairOrder,
  threat, enemyHpMul, enemyDmgMul, TRAP,
} from './data.js';
import { W, H, T, buildLevel, computeFlow, freeAt, lineClear } from './dungeon.js';
import { createPlayer, computeStats, setHeroWeapons, spawnEnemy, updatePlayer, updateEnemies, updateProjs, updatePickups, weaponDamage, spellDamage } from './entities.js';
import { makeElite, AFFIXES, updateElites, ELITES } from './elites.js';
import { updateTraps } from './trap.js';
import { updateTelegraphs, clearTelegraphs, telegraphCovers } from './gfx.js';
import { setModifiers, MODIFIERS, updateModifiers } from './modifiers.js';
import { In } from './input.js';
import { CL, foeId, logEvent } from './combatlog.js';
import { UNIQUES, UNIQUE_IDS, makeUnique, updateUniques, clearUniques, activeUnique, HZ, hazardAt } from './uniques.js';
import { clearRecap } from './recap.js';
import { useExperiment, restoreRunExperiment, experimentRows, KNOBS, KNOB_GROUPS, knobValue, currentExperiment } from './tuning.js';
import { multishotCost } from './scarcemana.js';

// ---------------------------------------------------------------- constants
export const LAB = {
  dt: 1 / 60,          // the fixed step every lab fight runs at
  maxTime: 120,        // a fight ends after this many seconds of game time
  tick: 0.5,           // seconds between life/mana snapshots in the log
  grace: 0.8,          // after the last foe falls, wait this long (death bolts, omen blasts still in the air)
  origin: 6,           // the arena's top-left floor tile in the 128 x 128 map
  store: 'seraphfall.lab', // localStorage key of the library
  format: 'seraphfall-lab-log', version: 1,
};
// the bot's skill: chance to react to a threat in time, to raise the shield instead of rolling (Blade), the
// life fraction it heals at, how much a ranged hero keeps its distance
export const BOT_SKILL = {
  novice: { react: 0.35, block: 0.35, perfect: 0.15, heal: 0.3, kite: 0.4 },
  average: { react: 0.6, block: 0.6, perfect: 0.35, heal: 0.42, kite: 0.75 },
  expert: { react: 0.88, block: 0.85, perfect: 0.65, heal: 0.5, kite: 1 },
};
const GEAR_SLOTS = ['main', 'off', 'armor', 'ring1', 'ring2', 'amulet'];
const clampN = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
const r2 = (v) => Math.round(v * 100) / 100;
const clone = (o) => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- seeded randomness
// The fight draws from a seeded stream. Drawing, particles, sound, number pop-ups and three.js keep real
// randomness: how often they draw depends on frame rate and on what the renderer has cached, and a headless
// run draws none at all, so they must not shift the stream the fight depends on.
const COSMETIC = /\/(three[^/\s]*|dressing|particles|ui|juice|rigged|heroes|models|assets|audio|lighting|fire|backdrop|textures|wisp|perf|main|labui|uniquefx)\.js/;
let realRandom = null, savedLimit = 10;
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const callerFrame = () => new Error().stack.split('\n')[3] || '';
function labSeed(seed) {
  if (!realRandom) { realRandom = Math.random; savedLimit = Error.stackTraceLimit; Error.stackTraceLimit = 4; }
  const next = mulberry32(seed >>> 0), real = realRandom;
  Math.random = function labRandom() { return COSMETIC.test(callerFrame()) ? real() : next(); };
}
function labUnseed() {
  if (realRandom) { Math.random = realRandom; realRandom = null; Error.stackTraceLimit = savedLimit; }
}
export const randomSeed = () => ((realRandom || Math.random)() * 1e9) >>> 0;

// ---------------------------------------------------------------- the library (characters, situations, elites)
const KINDS = ['characters', 'situations', 'elites', 'experiments'];
let lib = null;
function emptyLib() { return { characters: {}, situations: {}, elites: {}, experiments: {} }; }
export function library() {
  if (lib) return lib;
  lib = emptyLib();
  try { const s = JSON.parse(localStorage.getItem(LAB.store) || 'null'); if (s) for (const k of KINDS) Object.assign(lib[k], s[k] || {}); } catch (e) { /* unreadable: start fresh */ }
  // the examples come back when deleted, but never overwrite one of the same name
  for (const k of KINDS) for (const [n, v] of Object.entries(EXAMPLES[k])) if (!lib[k][n]) lib[k][n] = clone(v);
  return lib;
}
function saveLib() { try { localStorage.setItem(LAB.store, JSON.stringify(lib)); } catch (e) { console.warn('[lab] library not saved', e); } }
export function listLib(kind) { return Object.keys(library()[kind] || {}).sort((a, b) => a.localeCompare(b)); }
export function getLib(kind, name) { const v = library()[kind]?.[name]; return v ? clone(v) : null; }
export function putLib(kind, name, spec) {
  if (!KINDS.includes(kind) || !name) throw new Error(`[lab] unknown kind ${kind} or empty name`);
  library()[kind][name] = clone(spec); saveLib(); return name;
}
export function deleteLib(kind, name) { const had = !!library()[kind]?.[name]; delete library()[kind][name]; saveLib(); return had; }
export function exportLib() { return clone(library()); }
export function importLib(data, replace = false) {
  const d = typeof data === 'string' ? JSON.parse(data) : data;
  if (replace) lib = emptyLib();
  library();
  for (const k of KINDS) Object.assign(lib[k], clone(d[k] || {}));
  saveLib();
  return Object.fromEntries(KINDS.map((k) => [k, listLib(k).length]));
}
const resolve = (kind, x) => (typeof x === 'string' ? (getLib(kind, x) || (() => { throw new Error(`[lab] no ${kind.slice(0, -1)} named "${x}"`); })()) : clone(x));
// an experiment by name or as { knobs }; null, '' or undefined: none (the game as it ships)
export function resolveExperiment(x) {
  if (!x) return null;
  const e = resolve('experiments', x);
  return { name: e.name || (typeof x === 'string' ? x : 'unnamed'), note: e.note || '', knobs: { ...(e.knobs || {}) } };
}
// the experiment a fight runs with: the fight's own if it names one (null: none), else its character's
const fightExperiment = (spec, ch) => resolveExperiment(spec.experiment !== undefined ? spec.experiment : ch.experiment);

// ---------------------------------------------------------------- specs
// gear piece: weapons { kind, il, roll, gems }, armor { il, roll, gems }, jewels { kind: 'ring'|'amulet', school, il, roll, gems }
// gem: { c: 'ruby', t: 1..6 } or a legendary { c: 'ruby', c2: 'topaz', t }. A raw game item (from a save) is
// kept as it is: { item: {...} }.
export function defaultCharacter(path = 'sword') {
  const hero = HERO_ORDER.find((h) => HEROES[h].path === path);
  const main = SLOT_KINDS.main[path][0], off = SLOT_KINDS.off[path][0];
  return {
    path, hero, lvl: 1, picks: {}, life: 1, mana: 1,
    gear: {
      main: { kind: main, il: 1, roll: 1, gems: [] }, off: { kind: off, il: 1, roll: 1, gems: [] },
      armor: { il: 1, roll: 1, gems: [] }, ring1: { kind: 'ring', school: path, il: 1, roll: 1 }, ring2: null, amulet: null,
    },
  };
}
// gear as a hero might carry it on depth L: item level L, average rolls, a ring of the path, from depth 3 a
// second ring of another school and from depth 5 an amulet of the path (Resonance 2 of 3, not the full set)
export function typicalGear(path, L, gemTier = 0) {
  const g = defaultCharacter(path).gear, il = Math.max(1, L | 0);
  const gemsFor = (n, c) => (gemTier ? Array.from({ length: n }, () => ({ c, t: gemTier })) : []);
  const wc = { sword: 'ruby', bow: 'ruby', magic: 'sapphire' }[path], ac = 'ruby';
  g.main = { ...g.main, il, roll: 1.04, gems: gemsFor(1, wc) };
  g.off = { ...g.off, il, roll: 1.04, gems: gemsFor(2, 'ruby') };
  g.armor = { il, roll: 1.04, gems: gemsFor(3, ac) };
  g.ring1 = { kind: 'ring', school: path, il, roll: 1 };
  const other = path === 'magic' ? 'sword' : 'magic';
  g.ring2 = il >= 3 ? { kind: 'ring', school: other, il, roll: 1 } : null;
  g.amulet = il >= 5 ? { kind: 'amulet', school: path, il, roll: 1 } : null;
  return g;
}
export function defaultSituation() {
  return { arena: { w: 28, h: 20, biome: 'cellar', pillars: [] }, depth: 1, tier: 0, omens: [], wake: 'all', drops: true, hero: { x: 5, z: 10 }, foes: [] };
}

function makeGemItem(g) {
  if (!g || !GEMS[g.c]) return null;
  const t = clampN(g.t, 1, MAX_GEM_TIER, 1) | 0;
  if (g.c2 && GEMS[g.c2] && g.c2 !== g.c) {
    const [gem, gem2] = pairOrder(g.c, g.c2); // ADR 0050: the earlier colour comes first
    const gm = { id: nextId(), kind: 'gem', gem, gem2, legendary: true, t, il: 1 };
    gm.name = legendaryName(gm); return gm;
  }
  return { id: nextId(), kind: 'gem', gem: g.c, t, il: 1, name: `${GEM_TIERS[t - 1]} ${GEMS[g.c].name}` };
}
const socket = (it, gems) => { it.gems = it.gems.map((_, i) => makeGemItem(gems?.[i])); return it; };
function buildItem(slot, s, path) {
  if (!s) return null;
  if (s.item) return clone(s.item);
  const il = clampN(s.il, 1, 40, 1) | 0, roll = clampN(s.roll, 0.5, 1.5, 1);
  if (slot === 'main' || slot === 'off') {
    const kinds = SLOT_KINDS[slot][path];
    const kind = kinds.includes(s.kind) ? s.kind : kinds[0];
    return socket(makeWeapon(kind, il, { roll, name: `${WEAPONS[kind].nouns[0]} (lab, il ${il})` }), s.gems);
  }
  if (slot === 'armor') return socket(makeArmor(il, { roll, name: `Armor (lab, il ${il})` }), s.gems);
  const kind = slot === 'amulet' ? 'amulet' : 'ring', school = SCHOOL_NAME[s.school] ? s.school : path;
  const power = Math.max(1, Math.round((kind === 'ring' ? 6 + 2.5 * il : 10 + 4 * il) * roll));
  return socket({ id: nextId(), kind, il, school, power, gems: [null], name: `${kind === 'ring' ? 'Ring' : 'Amulet'} of ${SCHOOL_NAME[school]} (lab)` }, s.gems);
}
// a hero (the live G.player) to a character spec: gear is kept as raw items
export function characterFromHero(p, name) {
  const gear = {};
  for (const k of GEAR_SLOTS) gear[k] = p.eq[k] ? { item: clone(p.eq[k]) } : null;
  return { path: p.path, hero: p.hero || HERO_ORDER.find((h) => HEROES[h].path === p.path), lvl: p.lvl, picks: { ...p.picks }, life: 1, mana: 1, gear, ...(name ? { from: name } : {}) };
}
// a saved run (save.js format, s.player) to a character spec
export function characterFromSave(sp) {
  const gear = {};
  for (const k of GEAR_SLOTS) gear[k] = sp.eq?.[k] ? { item: clone(sp.eq[k]) } : null;
  return { path: sp.path, hero: sp.hero || HERO_ORDER.find((h) => HEROES[h].path === sp.path), lvl: sp.lvl || 1, picks: { ...(sp.picks || {}) }, life: 1, mana: 1, gear };
}
// a character spec's level, level-up picks and equipment as real game items (nothing on screen changes);
// `eq` (optional) is the hero's current equipment, kept for a weapon or armor slot the spec leaves empty.
// The gear simulator (js/gearsim.js) builds its heroes with this too.
export function characterKit(ch, path = ch.path, eq = {}) {
  const lvl = clampN(ch.lvl, 1, MAX_CHAR_LEVEL, 1) | 0;
  const picks = { life: 0, might: 0, armor: 0, mana: 0, roll: 0 };
  for (const [k, v] of Object.entries(ch.picks || {})) if (k in picks) picks[k] = clampN(v, 0, 20, 0) | 0;
  const g = ch.gear || {}, out = { ...eq };
  for (const k of GEAR_SLOTS) {
    const it = buildItem(k, g[k], path);
    if (it || (k !== 'main' && k !== 'off' && k !== 'armor')) out[k] = it;
  }
  return { lvl, picks, eq: out };
}
function applyCharacter(p, ch) {
  const kit = characterKit(ch, p.path, p.eq);
  p.lvl = kit.lvl;
  p.xp = XP_TABLE[p.lvl - 1]; p.levelUps = 0;
  p.picks = kit.picks;
  Object.assign(p.eq, kit.eq);
  p.bag = [];
  computeStats(); setHeroWeapons();
  p.hp = Math.max(1, Math.round(p.stats.maxHp * clampN(ch.life, 0.01, 1, 1)));
  p.mana = Math.round(p.stats.maxMana * clampN(ch.mana, 0, 1, 1));
}

// ---------------------------------------------------------------- the arena
const labBiome = (id) => ({ ...(BIOMES[id] || BIOMES.cellar), islands: false, bleed: undefined });
function arenaMap(sit) {
  const a = sit.arena || {}, w = clampN(a.w, 8, 100, 28) | 0, h = clampN(a.h, 8, 100, 20) | 0;
  const O = LAB.origin;
  const grid = new Uint8Array(W * H), roomId = new Int16Array(W * H).fill(-1);
  for (let y = O; y < O + h; y++) for (let x = O; x < O + w; x++) { grid[y * W + x] = T.FLOOR; roomId[y * W + x] = 0; }
  for (const [px, pz] of a.pillars || []) {
    const x = O + Math.round(px), y = O + Math.round(pz);
    if (x > O && y > O && x < O + w - 1 && y < O + h - 1) grid[y * W + x] = T.PILLAR;
  }
  for (let y = O - 1; y <= O + h; y++) for (let x = O - 1; x <= O + w; x++) if (grid[y * W + x] === T.VOID) grid[y * W + x] = T.WALL;
  const room = { id: 0, x: O, y: O, w, h, cx: O + w / 2, cy: O + h / 2, enemies: [], cleared: true, clean: 0, visited: true, activated: sit.wake === 'sight' };
  const L = clampN(sit.depth, 1, MAX_LEVEL, 1) | 0;
  return { L, W, H, grid, roomId, rooms: [room], start: 0, stairs: 0, keyRoom: -1, doorTiles: [], doorSet: new Set(), isBoss: false, isArena: true, biome: labBiome(a.biome), cracks: [], crackSet: new Set(), doorsOpen: true, w, h };
}
const toWorld = (x, z) => ({ x: LAB.origin + x, z: LAB.origin + z });

// what a foe is, for the log
function describeFoe(e) {
  return {
    id: foeId(e), name: e.name, type: e.type, ...(e.unique ? { unique: e.unique } : e.prop ? { prop: true } : {}), skin: e.skin || null, elite: e.affixes ? e.affixes.slice() : null,
    keybearer: !!e.keybearer, uber: !!e.uber, follower: !!e.labFollower, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp), dmg: r2(e.dmg), speed: r2(e.speed),
    x: r2(e.pos.x - LAB.origin), z: r2(e.pos.z - LAB.origin),
  };
}
function spawnFoe(f, sit, map, used) {
  const L = clampN(f.depth ?? sit.depth, 1, MAX_LEVEL, 1) | 0;
  const skin = SKINS[f.skin] ? f.skin : SKINS[sit.arena?.biome] ? sit.arena.biome : 'cellar';
  const type = ENEMIES[f.type] ? f.type : 'warrior';
  const at = toWorld(clampN(f.x, 0, map.w - 1, 1), clampN(f.z, 0, map.h - 1, 1));
  const room = map.rooms[0];
  const before = G.enemies.length;
  let e;
  if (UNIQUES[f.unique]) { e = makeUnique(f.unique, at.x, at.z, room, L); if (sit.wake !== 'sight') e.active = true; }
  else if (f.elite) {
    const tpl = f.elite.template ? getLib('elites', f.elite.template) : null;
    const affixes = (tpl?.affixes || f.elite.affixes || []).filter((k) => AFFIXES[k]);
    e = makeElite(at.x, at.z, room, L, used, type, { affixes, biome: skin, name: f.elite.name || tpl?.title || undefined, uber: !!f.keybearer, key: !!f.keybearer });
  } else if (f.keybearer) e = makeElite(at.x, at.z, room, L, used, type, { biome: skin, uber: true, key: true }); // Uber Elite with the key: rolled affixes, one more than an elite
  else e = spawnEnemy(type, at.x, at.z, room, skin, L);
  // the rest of what came with it (packleader followers) follows its multipliers too
  for (const o of G.enemies.slice(before)) {
    o.skin = skin; if (o !== e) o.labFollower = true;
    if (f.hp && f.hp !== 1) { o.hp = o.maxHp = Math.max(1, Math.round(o.maxHp * clampN(f.hp, 0.05, 50, 1))); }
    if (f.dmg && f.dmg !== 1) o.dmg *= clampN(f.dmg, 0.05, 50, 1);
    if (f.face !== undefined) o.face = +f.face;
  }
  return e;
}

// ---------------------------------------------------------------- setup
let host = null; // main.js: { scene, teardown, applyLighting, heroHud, setDifficulty }
export function initLabHost(h) { host = h; }

// Build the arena, the hero and the foes of a fight (no fight runs yet). Deterministic for a given seed.
// keepSeed: leave the fight's seeded stream in place (startFight); otherwise Math.random is real again.
export function setupFight(spec, keepSeed = false) {
  const ch = resolve('characters', spec.character), sit = resolve('situations', spec.situation);
  const seed = (spec.seed ?? 1) >>> 0;
  CL.on = false;
  host.teardown();
  const exp = fightExperiment(spec, ch);
  useExperiment(exp);
  labSeed(seed);
  host.setDifficulty(clampN(sit.tier, 0, DIFFICULTIES.length - 1, 0) | 0);
  LOOT_CAP.il = 0;
  const map = arenaMap(sit);
  Object.assign(G, {
    zone: 'dungeon', townStash: null, dungeonStash: null, portal: null, channel: null, stairWalk: null, hunt: null, traps: [],
    depths: {}, deepest: map.L, levelSig: null, levelSeed: seed, depthReset: false, keyHeld: false, boss: null, bossActive: false,
    _bossDark: 0, gaze: 0, _corrK: 0, _bossCleansed: false, map, level: map.L, biome: map.biome, enemies: [], projs: [], pickups: [], chests: [],
    revealed: new Uint8Array(W * H).fill(1), hitstop: 0, shake: 0, time: 0, flow: null, god: false,
    run: { uberFree: true, kills: 0, startTime: 0, dust: 0, eliteTotal: 0, elites: 0 },
  });
  clearRecap(); clearTelegraphs(); clearUniques();
  setModifiers(sit.omens || []);
  const built = buildLevel(map);
  G.built = built; G.levelGroup = built.group; G.doors = built.doors;
  host.scene.add(built.group);
  host.applyLighting(G.biome);
  // the hero
  const p = createPlayer(PATHS[ch.path] ? ch.path : 'sword', HEROES[ch.hero]?.path === ch.path ? ch.hero : null);
  host.scene.add(p.model.group);
  applyCharacter(p, ch);
  const hp = toWorld(clampN(sit.hero?.x, 0, map.w - 1, 2), clampN(sit.hero?.z, 0, map.h - 1, map.h / 2));
  p.pos.set(hp.x, 0, hp.z); p.iframes = 0; p.model.group.position.copy(p.pos);
  host.heroHud(p);
  // the foes, from their own stream (a different hero must not change who they are)
  labSeed(seed + 1);
  CL.nextId = 1;
  const used = new Set();
  for (const f of sit.foes || []) spawnFoe(f, sit, map, used);
  for (const e of G.enemies) foeId(e);
  const first = G.enemies[0];
  p.face = first ? Math.atan2(first.pos.x - p.pos.x, first.pos.z - p.pos.z) : 0;
  p.model.group.rotation.y = p.face;
  computeFlow(p.pos.x, p.pos.z);
  if (keepSeed) labSeed(seed + 2); else labUnseed();
  return { ch, sit, seed, exp };
}

// ---------------------------------------------------------------- the fight
let F = null; // the fight in progress (or the last one)
export const currentFight = () => F;

export function heroSheet(p) {
  const s = p.stats;
  return {
    path: p.path, hero: p.hero, lvl: p.lvl, picks: { ...p.picks }, maxHp: s.maxHp, maxMana: s.maxMana, hp: Math.round(p.hp), mana: Math.round(p.mana),
    armor: s.armor, dr: r2(s.armor / (s.armor + 60)), regen: r2(s.regen), manaRegen: r2(s.manaRegen), speed: r2(s.speed), dodgeCd: r2(s.dodgeCd),
    weapon: { main: p.eq.main?.name, dmg: r2(weaponDamage('main')), spell: r2(spellDamage()) },
    mul: { main: r2(s.mul.main), off: r2(s.mul.off), magic: r2(s.mul.magic) }, atkSpd: { main: r2(s.atkSpd.main), off: r2(s.atkSpd.off) },
    lifesteal: s.lifesteal, manaOnHit: s.manaOnHit, mythic: s.mythic, resonance: s.resonance,
    gear: Object.fromEntries(GEAR_SLOTS.map((k) => [k, p.eq[k] ? clone(p.eq[k]) : null])),
  };
}

// Start a fight: driver 'human' (the keyboard / pad), 'bot' or 'replay' (spec.inputs from an earlier log)
export function startFight(spec) {
  const driver = ['human', 'bot', 'replay'].includes(spec.driver) ? spec.driver : 'bot';
  const { ch, sit, seed, exp } = setupFight(spec, true);
  const p = G.player;
  F = {
    seed, driver, ch, sit, exp, actions: 0, wasPressed: {}, t: 0, step: 0, maxTime: clampN(spec.maxTime, 5, 1800, LAB.maxTime), ended: false, outcome: null,
    acc: 0, speed: clampN(spec.speed, 0.1, 16, 1), pend: {}, flowT: 0, nextTick: 0, graceT: 0,
    bot: driver === 'bot' ? makeBot(spec.bot) : null,
    inputs: [], inKey: '', replay: driver === 'replay' ? { list: spec.inputs || [], i: 0, cur: null } : null,
    drops: sit.drops !== false, name: spec.name || null,
  };
  F.hero0 = heroSheet(p);
  CL.events = []; CL.clock = () => F.t;
  CL.onNewFoe = (e) => { e.skin ??= G.biome.id; logEvent({ k: 'spawn', ...describeFoe(e) }); };
  F.foes0 = G.enemies.map(describeFoe);
  CL.on = true;
  G.lab = F; G.mode = 'play';
  logEvent({ k: 'start', hp: Math.round(p.hp), mana: Math.round(p.mana), foes: F.foes0.length });
  return F;
}

// ---- inputs. The fight reads `In` like the game does; the bot and replays write it, the player's is recorded.
const HELD = ['attack', 'bow', 'spell', 'lock'];
const PRESSED = ['attack', 'bow', 'dodge', 'spell', 'heal'];
const q = (v) => Math.round(v * 100) / 100;
function inputState() {
  let h = 0, pr = 0;
  HELD.forEach((k, i) => { if (In.held[k]) h |= 1 << i; });
  PRESSED.forEach((k, i) => { if (In.pressed[k]) pr |= 1 << i; });
  return [q(In.move.x), q(In.move.y), q(In.aim.x), q(In.aim.y), In.aimActive ? 1 : 0, h, pr];
}
function setInput(st) {
  const [mx, my, ax, ay, act, h, pr] = st || [0, 0, 0, 0, 0, 0, 0];
  In.move.x = mx; In.move.y = my; In.aim.x = ax; In.aim.y = ay; In.aimActive = !!act;
  In.held = {}; In.pressed = {};
  HELD.forEach((k, i) => { In.held[k] = !!(h & (1 << i)); });
  PRESSED.forEach((k, i) => { In.pressed[k] = !!(pr & (1 << i)); });
}
function recordInput() {
  const st = inputState(), key = st.join(',');
  if (key !== F.inKey) { F.inKey = key; F.inputs.push([F.step, ...st]); }
}
function replayInput() {
  const R = F.replay;
  while (R.i < R.list.length && R.list[R.i][0] <= F.step) { R.cur = R.list[R.i].slice(1); R.i++; }
  setInput(R.cur);
}

// One fixed step of the fight: what main.js updatePlay does, minus the depth around it
export function stepFight() {
  if (!F || F.ended) return;
  const p = G.player, dt = LAB.dt;
  if (F.driver === 'bot') botThink(F.bot);
  else if (F.driver === 'replay') replayInput();
  else recordInput();
  // the player's workload: every new button press counts (a button pressed on every step, as the bot does, once)
  for (const k of PRESSED) { const on = !!In.pressed[k]; if (on && !F.wasPressed[k]) F.actions++; F.wasPressed[k] = on; }
  let gdt = dt;
  if (G.hitstop > 0) { G.hitstop -= dt; gdt = dt * 0.15; }
  G.time += gdt; F.t += gdt; F.step++;
  updatePlayer(gdt);
  F.flowT -= gdt;
  if (F.flowT <= 0) { F.flowT = 0.25; computeFlow(p.pos.x, p.pos.z); }
  updateEnemies(gdt);
  updateProjs(gdt);
  if (F.drops) updatePickups(gdt);
  updateTraps(gdt);
  updateElites(gdt);
  updateUniques(gdt);
  updateTelegraphs(gdt);
  updateModifiers(gdt);
  if (F.t >= F.nextTick) {
    F.nextTick += LAB.tick;
    const foes = {};
    for (const e of G.enemies) if (!e.dead) foes[foeId(e)] = Math.round(e.hp);
    logEvent({ k: 'tick', hp: Math.round(p.hp), mana: Math.round(p.mana), foes });
  }
  // the end
  if (p.dead) return endFight('death');
  const alive = G.enemies.some((e) => !e.dead && !e.prop);
  const pending = G.projs.some((pr) => pr.owner === 'e') || G.telegraphs.some((t) => t.onFire);
  if (!alive) { F.graceT += gdt; if (F.graceT >= LAB.grace && !pending) return endFight('victory'); }
  if (F.t >= F.maxTime) return endFight(alive ? 'timeout' : 'victory');
}

function endFight(outcome) {
  F.ended = true; F.outcome = outcome;
  logEvent({ k: 'end', outcome, hp: Math.round(G.player.hp), mana: Math.round(G.player.mana) });
  CL.on = false; CL.onNewFoe = null;
  F.result = summarize();
  F.events = CL.events; CL.events = [];
  labUnseed();
  restoreRunExperiment();
  return outcome;
}
export function abortFight() {
  if (F && !F.ended) endFight('aborted');
  return F;
}

// ---- the result: who did what to whom
function summarize() {
  const ev = CL.events, p = G.player;
  const foes = {};
  const foe = (id) => (foes[id] ??= { dealt: 0, hits: 0, taken: 0, hitsTaken: 0, avoided: 0, escapes: 0, killedAt: null });
  for (const f of F.foes0) foe(f.id);
  const skills = {}, casts = {};
  let dealt = 0, taken = 0, avoided = 0, escapes = 0, blocked = 0, parried = 0, healed = 0, omenDealt = 0;
  for (const e of ev) {
    if (e.k === 'hit') {
      const f = foe(e.to);
      if (e.by === 'hero') { f.taken += e.dmg; f.hitsTaken++; dealt += e.dmg; const s = (skills[e.skill] ??= { hits: 0, dmg: 0 }); s.hits++; s.dmg += e.dmg; }
      else { omenDealt += e.dmg; f.taken += e.dmg; }
    } else if (e.k === 'hurt') {
      taken += e.dmg; if (e.blocked) blocked++; if (e.parry) parried++;
      if (e.from) { const f = foe(e.from); f.dealt += e.dmg; f.hits++; }
    } else if (e.k === 'avoid') { avoided++; if (e.from) foe(e.from).avoided++; }
    else if (e.k === 'escape') { escapes++; foe(e.id).escapes++; }
    else if (e.k === 'kill') { if (foes[e.id]) foes[e.id].killedAt = e.t; }
    else if (e.k === 'cast') { casts[e.skill] = (casts[e.skill] || 0) + 1; if (e.amt && e.skill !== 'orb-mana') healed += e.amt; }
  }
  const time = r2(F.t);
  return {
    outcome: F.outcome, time, hp: Math.round(p.hp), maxHp: p.stats.maxHp, mana: Math.round(p.mana), maxMana: p.stats.maxMana,
    kills: Object.values(foes).filter((f) => f.killedAt !== null).length, foes: Object.keys(foes).length,
    left: G.enemies.filter((e) => !e.dead).map((e) => ({ id: foeId(e), hp: Math.round(e.hp), maxHp: Math.round(e.maxHp) })),
    dealt: Math.round(dealt), taken: Math.round(taken), omenDealt: Math.round(omenDealt), healed: Math.round(healed),
    leeched: Math.round(p.leeched || 0), // life steal that reached life (ADR 0046)
    dps: time ? r2(dealt / time) : 0, dtps: time ? r2(taken / time) : 0, avoided, escapes, blocked, parried, casts, skills, byFoe: foes,
    // clearing speed (foes slain per minute) and workload (button presses per minute)
    kpm: time ? r2(Object.values(foes).filter((f) => f.killedAt !== null).length / time * 60) : 0,
    actions: F.actions, apm: time ? r2(F.actions / time * 60) : 0,
    experiment: F.exp ? F.exp.name : null,
  };
}

// the fight as a JSON log
export function fightLog(f = F, opts = {}) {
  if (!f) return null;
  const log = {
    format: LAB.format, version: LAB.version, name: f.name, seed: f.seed, driver: f.driver, bot: f.bot ? { skill: f.bot.skillName } : null,
    dt: LAB.dt, steps: f.step, character: f.ch, situation: f.sit, hero: f.hero0, foes: f.foes0, result: f.result || null,
    experiment: f.exp ? { ...f.exp, changes: experimentRows(f.exp) } : null,
    events: f.events || CL.events,
  };
  if (f.driver === 'human' || opts.inputs) log.inputs = f.inputs;
  if (f.driver === 'replay') log.inputs = f.replay.list;
  return log;
}

// Run a whole fight at once without drawing (the bot or a replay), and return its log.
export function runFight(spec) {
  const f = startFight({ ...spec, driver: spec.driver === 'replay' ? 'replay' : 'bot' });
  const max = Math.ceil(f.maxTime / LAB.dt) + 600;
  for (let i = 0; i < max && !f.ended; i++) stepFight();
  if (!f.ended) endFight('timeout');
  G.mode = 'lab';
  return fightLog(f);
}

// In real time (main.js calls this every frame while a lab fight is shown): fixed steps, so the fight runs
// the same as headless. A press of the player that falls between two steps is kept for the next one.
export function labFrame(rawDt) {
  if (!F || F.ended) return;
  if (F.driver === 'human') {
    for (const k of PRESSED) if (In.pressed[k]) F.pend[k] = true;
  }
  F.acc += Math.min(0.1, rawDt) * F.speed;
  let first = true;
  const held = F.driver === 'human' ? { ...In.pressed } : null;
  while (F.acc >= LAB.dt && !F.ended) {
    F.acc -= LAB.dt;
    if (F.driver === 'human') {
      In.pressed = first ? { ...held, ...F.pend } : {};
      if (first) F.pend = {};
      first = false;
    }
    stepFight();
  }
}

// ---------------------------------------------------------------- the bot
// A scripted hero: fights the nearest foe the way its path wants (the Blade up close, the Hunter and the
// Mystic at range), uses its skills on cooldown when they pay off, heals when low and reacts to what it can
// see coming (wind-ups, telegraphed circles, bolts) with a roll or, for the Blade, the shield. How often it
// reacts in time is its skill (BOT_SKILL). Every decision draws from the fight's seeded stream.
function makeBot(o = {}) {
  const skillName = BOT_SKILL[o?.skill] ? o.skill : 'average';
  return { skillName, sk: { ...BOT_SKILL[skillName], ...(o?.tune || {}) }, seen: new Map(), block: 0, tap: 0, dodgeDir: null, side: 1, sideT: 0 };
}
// the boss it fights: a Unique, or the Archon (tools/curve/seraphfall.mjs)
const bossNow = () => activeUnique() || (G.boss?.active && !G.boss.dead ? G.boss : null);
const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };
function threatsFor(p) {
  const out = [];
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    if (e.state === 'windup' && !e.gap && e.def.kind === 'melee' && d <= e.def.range + 0.9 && e.t < 0.22)
      out.push({ key: `w${foeId(e)}:${Math.round((F.t + e.t) * 20)}`, kind: 'melee', x: e.pos.x, z: e.pos.z, eta: e.t, front: true });
  }
  const uq = bossNow();
  if (uq) uniqueThreats(p, out);
  else for (const t of G.telegraphs) {
    if (t.shape !== 'circle' || t.dead) continue;
    const left = t.dur - t.t;
    if (left < 0.45 && Math.hypot(p.pos.x - t.x, p.pos.z - t.z) <= t.r + p.r + 0.2) out.push({ key: t, kind: 'zone', x: t.x, z: t.z, eta: left });
  }
  for (const pr of G.projs) {
    if (pr.owner !== 'e') continue;
    const x = pr.mesh.position.x, z = pr.mesh.position.z, rx = p.pos.x - x, rz = p.pos.z - z;
    const v2 = pr.vx * pr.vx + pr.vz * pr.vz; if (!v2) continue;
    const tc = (rx * pr.vx + rz * pr.vz) / v2; if (tc < 0 || tc > 0.4) continue;
    const mx = x + pr.vx * tc - p.pos.x, mz = z + pr.vz * tc - p.pos.z;
    if (Math.hypot(mx, mz) < p.r + pr.r + 0.25) out.push({ key: pr, kind: 'bolt', x, z, eta: tc, vx: pr.vx, vz: pr.vz, front: true });
  }
  return out;
}
// A Unique boss's fight (ADR 0088): the bot reads every shape of red mark and the shockwave rings
function uniqueThreats(p, out) {
  for (const t of G.telegraphs) {
    if (t.dead || t.safe || !t.onFire) continue;
    const left = t.dur - t.t;
    if (left < 0.3 && telegraphCovers(t, p.pos.x, p.pos.z, p.r + 0.1)) { const v = wayOut(t, p); out.push({ key: t, kind: 'dir', x: t.x, z: t.z, vx: v.x, vz: v.z, eta: left }); }
  }
  for (const h of HZ) {
    if (h.k !== 'ring' || h.hit) continue;
    const dx = p.pos.x - h.x, dz = p.pos.z - h.z, d = Math.hypot(dx, dz), eta = (d - h.r) / h.speed;
    if (eta < 0 || eta > 0.16 || Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - h.gapA), Math.cos(Math.atan2(dx, dz) - h.gapA))) < h.gapW / 2 - 0.1) continue;
    out.push({ key: h, kind: 'dir', x: h.x, z: h.z, vx: -dx / (d || 1), vz: -dz / (d || 1), eta }); // through the ring
  }
}
// the shortest way out of a red mark
function wayOut(t, p) {
  if (t.shape === 'line') { const c = Math.cos(t.angle), s = Math.sin(t.angle), side = (p.pos.x - t.x) * c - (p.pos.z - t.z) * s; return side >= 0 ? { x: c, z: -s } : { x: -c, z: s }; }
  const dx = p.pos.x - t.x, dz = p.pos.z - t.z;
  if (t.shape === 'cone') { let a = Math.atan2(dx, dz) - t.angle; a = Math.atan2(Math.sin(a), Math.cos(a)); const b = t.angle + (a >= 0 ? 1 : -1) * Math.PI / 2; return t.half > 1.3 || Math.hypot(dx, dz) > t.r - 1.5 ? norm(dx || 0.01, dz) : { x: Math.sin(b), z: Math.cos(b) }; }
  return norm(dx || 0.01, dz);
}
// What a player does in such a fight besides dodging, in order: walk out of a mark or a pool early, get back from an
// arena's edge, light a candle, keep moving. Returns a direction or null.
function uniqueWalk(b, p, e) {
  const sk = b.sk, S = e.S || {};
  for (const t of G.telegraphs) if (!t.dead && !t.safe && t.onFire && t.t > (1.05 - sk.react) * 0.7 && telegraphCovers(t, p.pos.x, p.pos.z, p.r + 0.25)) {
    if (!b.seen.has(`w${t.group.id}`)) b.seen.set(`w${t.group.id}`, Math.random() < 0.35 + sk.react * 0.65); // did it notice in time?
    if (b.seen.get(`w${t.group.id}`)) { const v = wayOut(t, p); return steer(p, v.x, v.z); }
  }
  for (const h of HZ) {
    if (h.k === 'edge' && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) > h.R - 1.2) return steer(p, h.x - p.pos.x, h.z - p.pos.z);
    if (h.k === 'gap' && hazardAt(h, p.pos.x, p.pos.z, 0.6)) { const v = wayOut(h, p); return steer(p, v.x, v.z); }
    if (h.k === 'pool' && !(h.kind === 'wax' && !(h.burn > 0) && S.dark > 0) && hazardAt(h, p.pos.x, p.pos.z, 0.5)) return steer(p, p.pos.x - h.x || 0.01, p.pos.z - h.z);
    if (h.k === 'ring' && !h.hit) { // towards the gap while there is time
      const dx = p.pos.x - h.x, dz = p.pos.z - h.z, d = Math.hypot(dx, dz), eta = (d - h.r) / h.speed; let a = h.gapA - Math.atan2(dx, dz); a = Math.atan2(Math.sin(a), Math.cos(a));
      if (eta > 0 && eta < 1.4 && Math.abs(a) > h.gapW / 2 - 0.25 && Math.abs(a) * d < eta * p.stats.speed * 0.9 + 1) return steer(p, dz / (d || 1) * Math.sign(a), -dx / (d || 1) * Math.sign(a));
    }
  }
  if (S.seam && S.seam.warm < 0.6) { const h = S.seam, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, off = dx * Math.cos(h.a) - dz * Math.sin(h.a); if (Math.abs(off) < 1.7) { const s = h.dir * (dx * Math.sin(h.a) + dz * Math.cos(h.a)) > 0 ? 1 : -1; return steer(p, Math.cos(h.a) * (Math.abs(off) < 0.5 ? s : Math.sign(off)), -Math.sin(h.a) * (Math.abs(off) < 0.5 ? s : Math.sign(off))); } }
  if (e.unique === 'moth' && !S.inLight) { // stand by a burning candle so she comes into its light; light one if few burn
    const near = (list) => list.map((c) => ({ c, d: Math.hypot(c.x - p.pos.x, c.z - p.pos.z) })).sort((a, c) => a.d - c.d)[0], lit = S.candles.filter((c) => c.lit), t = lit.length < 3 ? near(S.candles.filter((c) => !c.lit)) : near(lit);
    if (t && t.d > 1.3) return steer(p, t.c.x - p.pos.x, t.c.z - p.pos.z);
  }
  return null;
}
// the walkable direction closest to (dx, dz)
function steer(p, dx, dz) {
  const base = Math.atan2(dx, dz);
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2, Math.PI]) {
    const a = base + off, x = Math.sin(a), z = Math.cos(a);
    if (freeAt(p.pos.x + x * 1.1, p.pos.z + z * 1.1, 0.4)) return { x, z };
  }
  return { x: 0, z: 0 };
}
function botThink(b) {
  const p = G.player, s = p.stats, sk = b.sk;
  setInput(null);
  if (p.dead) return;
  const foes = G.enemies.filter((e) => !e.dead);
  // still holding the shield up / letting a charge tap go
  const releasing = b.tap === 1; b.tap = 0; // a tap of Y last step is let go now (setInput cleared it): Shield Charge
  if (!foes.length) return;
  let tgt = null, td = 1e9;
  const boss = bossNow(), lure = boss ? foes.filter((e) => e.prop && (e.lure === true || (e.lure === 'some' && b.sk.react > 0.5 && Math.hypot(boss.pos.x - p.pos.x, boss.pos.z - p.pos.z) > 5))) : [];
  for (const e of foes) { const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - (e.def.kind === 'ranged' && p.path !== 'sword' ? 1.5 : 0); if (d < td) { td = d; tgt = e; } }
  if (boss) { // small foes at his heels first, then what the bar tells it to shoot, then the boss
    const at = (e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z), close = foes.filter((e) => !e.prop && !e.unique && at(e) < 4.5), pool = close.length ? close : lure.length ? lure : [boss];
    tgt = pool.reduce((m, e) => (at(e) < at(m) ? e : m)); td = at(tgt);
  }
  const dx = tgt.pos.x - p.pos.x, dz = tgt.pos.z - p.pos.z, d = Math.hypot(dx, dz), to = norm(dx, dz);
  const aim = () => { In.aim.x = to.x; In.aim.y = to.z; In.aimActive = true; };
  const near = (r) => foes.filter((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= r + e.r).length;
  const reserve = s.healCost;
  // ---- heal
  if (p.hp < s.maxHp * sk.heal && p.healCd <= 0 && p.mana >= s.healCost) In.pressed.heal = true;
  // ---- threats: decide once per threat whether the bot saw it in time
  if (b.block > 0) {
    b.block -= LAB.dt; In.held.spell = true;
    if (b.blockAt) { const a = norm(b.blockAt.x - p.pos.x, b.blockAt.z - p.pos.z); In.aim.x = a.x; In.aim.y = a.z; In.aimActive = true; }
    return;
  }
  for (const th of threatsFor(p)) {
    if (b.seen.has(th.key)) continue;
    const r = Math.random();
    let act = r < sk.react ? 'dodge' : 'none';
    if (act === 'dodge' && p.path === 'sword' && th.front && Math.random() < sk.block && p.mana >= PLAYER.block.mana && !(p.guardBreakT > 0)) act = 'block';
    b.seen.set(th.key, act);
    if (b.seen.size > 400) b.seen.delete(b.seen.keys().next().value);
    if (act === 'block') {
      // a well-timed raise parries (perfect window); otherwise it is raised early and just blocks
      const perfect = Math.random() < sk.perfect;
      b.block = perfect ? Math.max(0.05, th.eta) + 0.18 : 0.5;
      b.blockAt = { x: th.x, z: th.z };
      if (!perfect || th.eta < PLAYER.block.perfect) { In.pressed.spell = true; In.held.spell = true; const a = norm(th.x - p.pos.x, th.z - p.pos.z); In.aim.x = a.x; In.aim.y = a.z; In.aimActive = true; return; }
      b.block = 0; b.delayBlock = { t: th.eta - 0.08, at: b.blockAt }; // raise just before it lands
    } else if (act === 'dodge' && p.dodgeCd <= 0 && p.dodgeT <= 0) {
      let v;
      if (th.kind === 'dir') v = { x: th.vx, z: th.vz };
      else if (th.kind === 'bolt') { v = norm(-th.vz, th.vx); if (Math.hypot(p.pos.x + v.x - th.x, p.pos.z + v.z - th.z) < Math.hypot(p.pos.x - v.x - th.x, p.pos.z - v.z - th.z)) v = { x: -v.x, z: -v.z }; }
      else v = norm(p.pos.x - th.x || 0.01, p.pos.z - th.z);
      const w = steer(p, v.x, v.z);
      In.move.x = w.x; In.move.y = w.z; In.pressed.dodge = true;
      return;
    }
  }
  if (b.delayBlock) {
    b.delayBlock.t -= LAB.dt;
    if (b.delayBlock.t <= 0) {
      b.block = 0.3; b.blockAt = b.delayBlock.at; b.delayBlock = null;
      In.pressed.spell = true; In.held.spell = true;
      const a = norm(b.blockAt.x - p.pos.x, b.blockAt.z - p.pos.z); In.aim.x = a.x; In.aim.y = a.z; In.aimActive = true;
      return;
    }
  }
  // ---- fight
  const go = boss ? uniqueWalk(b, p, boss) : null;
  if (p.path === 'sword') {
    if (go) { In.move.x = go.x; In.move.y = go.z; }
    else if (d > 1.55) { const w = steer(p, dx, dz); In.move.x = w.x; In.move.y = w.z; }
    aim();
    // Shield Charge: a tap of Y, at a foe a few steps away
    if (!releasing && d > 2.6 && d < PLAYER.charge.dist + 0.6 && p.chargeCd <= 0 && p.mana >= s.chargeCost + reserve && p.atkT <= 0 && lineClear(p.pos.x, p.pos.z, tgt.pos.x, tgt.pos.z)) {
      In.pressed.spell = true; In.held.spell = true; b.tap = 1; return;
    }
    if (near(PLAYER.cleave.range) >= 2 && p.cleaveCd <= 0 && p.mana >= s.cleaveCost + reserve && p.atkT <= 0) In.pressed.bow = true;
    else if (d <= PLAYER.swordRange + tgt.r) In.pressed.attack = true;
    return;
  }
  // ranged heroes: keep the distance (as well as their skill allows), strafe, shoot
  const want = p.path === 'bow' ? 7 : 6, close = want - 2.5 * sk.kite;
  b.sideT -= LAB.dt; if (b.sideT <= 0) { b.sideT = 1.5 + Math.random() * 1.5; b.side = Math.random() < 0.5 ? 1 : -1; }
  let mv = null;
  if (go) mv = go;
  else if (d < close) mv = steer(p, -dx, -dz);
  else if (d > want + 2.5 || !lineClear(p.pos.x, p.pos.z, tgt.pos.x, tgt.pos.z)) mv = steer(p, dx, dz);
  else if (sk.kite > 0.5) { const w = steer(p, -to.z * b.side, to.x * b.side); const k = boss ? 1 : 0.5; mv = { x: w.x * k, z: w.z * k }; }
  if (mv) { In.move.x = mv.x; In.move.y = mv.z; }
  aim();
  if (p.path === 'bow') {
    const inRange = d <= 13;
    if (inRange) In.held.attack = true;
    const cone = foes.filter((e) => { const ex = e.pos.x - p.pos.x, ez = e.pos.z - p.pos.z; return Math.hypot(ex, ez) < 11 && Math.abs(Math.atan2(Math.sin(Math.atan2(ex, ez) - Math.atan2(dx, dz)), Math.cos(Math.atan2(ex, ez) - Math.atan2(dx, dz)))) < 0.55; }).length;
    if (inRange && cone >= 2 && (p.multiCd || 0) <= 0 && p.mana >= multishotCost(s) + reserve) In.pressed.bow = true;
    // the snare at its feet when something reaches it
    const melee = foes.some((e) => e.def.kind !== 'ranged' && e.def.kind !== 'shade' && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 2.6);
    if (melee && (p.trapCd || 0) <= 0 && p.mana >= TRAP.cost + reserve) In.pressed.spell = true;
  } else {
    if (d <= 9.5) In.held.attack = true;
    if (near(PLAYER.novaRadius * s.spellArea) >= 1 && (p.novaCd || 0) <= 0 && p.mana >= s.novaCost + reserve && near(2.2) >= 1) In.pressed.bow = true;
    else if (d <= 11 && p.spellCd <= 0 && p.mana >= s.spellCost + reserve && (near(4) >= 2 || tgt.hp > s.spellCost)) In.pressed.spell = true;
  }
}

// ---------------------------------------------------------------- catalogue (for the editor and for scripts)
export function catalogue() {
  return {
    paths: Object.fromEntries(Object.entries(PATHS).map(([k, v]) => [k, v.name])),
    heroes: Object.fromEntries(HERO_ORDER.map((h) => [h, { name: HEROES[h].name, path: HEROES[h].path }])),
    levelChoices: LEVEL_CHOICES, maxLevel: MAX_CHAR_LEVEL,
    slotKinds: SLOT_KINDS, gems: Object.keys(GEMS), gemTiers: GEM_TIERS, schools: Object.keys(SCHOOL_NAME),
    enemies: Object.fromEntries(Object.entries(ENEMIES).map(([k, v]) => [k, { kind: v.kind, hp: v.hp, dmg: v.dmg, speed: v.speed }])),
    skins: Object.fromEntries(Object.entries(SKINS).map(([b, m]) => [b, Object.fromEntries(Object.entries(m).map(([t, [n]]) => [t, n]))])),
    biomes: ['forest', 'cellar', 'hell', 'heaven'],
    affixes: Object.fromEntries(Object.entries(AFFIXES).map(([k, v]) => [k, { label: v.label, desc: v.desc }])),
    uniques: Object.fromEntries(UNIQUE_IDS.map((id) => [id, { name: UNIQUES[id].name, depth: UNIQUES[id].depth }])),
    omens: Object.fromEntries(Object.entries(MODIFIERS).map(([k, v]) => [k, { name: v.name, kind: v.kind, desc: v.desc }])),
    difficulties: DIFFICULTIES.map((d) => d.name), maxDepth: MAX_LEVEL,
    depthScaling: Object.fromEntries(Array.from({ length: MAX_LEVEL }, (_, i) => [i + 1, { threat: threat(i + 1), hp: r2(enemyHpMul(i + 1)), dmg: r2(enemyDmgMul(i + 1)) }])),
    eliteMul: { hp: ELITES.hpMul, dmg: ELITES.dmgMul }, botSkills: Object.keys(BOT_SKILL), dt: LAB.dt,
  };
}

// ---------------------------------------------------------------- examples (always in the library)
const ex = (path, lvl, L, picks, gemTier = 0) => ({ ...defaultCharacter(path), lvl, picks, gear: typicalGear(path, L, gemTier) });
// the same hero with emeralds (tier 3) in the weapon and in the quiver or spellbook: life steal builds (ADR 0046)
const exLeech = (path) => {
  const c = ex(path, 3, 4, { life: 1, might: 1 }, 1), em = (n) => Array.from({ length: n }, () => ({ c: 'emerald', t: 3 }));
  c.gear.main = { ...c.gear.main, gems: em(1) };
  if (path !== 'sword') c.gear.off = { ...c.gear.off, gems: em(2) };
  return c;
};
const EXAMPLES = {
  characters: {
    'Blade L1 starter': defaultCharacter('sword'),
    'Hunter L1 starter': defaultCharacter('bow'),
    'Mystic L1 starter': defaultCharacter('magic'),
    'Blade L3 depth 4': ex('sword', 3, 4, { life: 1, might: 1 }, 1),
    'Hunter L3 depth 4': ex('bow', 3, 4, { life: 1, might: 1 }, 1),
    'Mystic L3 depth 4': ex('magic', 3, 4, { life: 1, might: 1 }, 1),
    'Blade L3 depth 4 (life steal)': exLeech('sword'),
    'Hunter L3 depth 4 (life steal)': exLeech('bow'),
    'Mystic L3 depth 4 (life steal)': exLeech('magic'),
    'Mystic L3 depth 4 (experimental)': { ...ex('magic', 3, 4, { life: 1, might: 1 }, 1), experiment: 'Mystic bigger blasts' },
  },
  experiments: {
    'Blade +20 % power': { note: 'Every hit of the Blade deals 20 % more.', knobs: { 'PLAYER.blade.power': 1.2 } },
    'Hunter -20 % power': { note: 'Every hit of the Hunter deals 20 % less.', knobs: { 'PLAYER.hunter.power': 0.8 } },
    'Mystic +20 % power': { note: 'Every hit of the Mystic deals 20 % more.', knobs: { 'PLAYER.mystic.power': 1.2 } },
    'Mystic bigger blasts': {
      note: 'A first try at a more brachial Mystic: wider, harder, more frequent Arcane Nova and wider bursts.',
      knobs: { 'PLAYER.novaRadius': 1.25, 'PLAYER.novaMul': 1.3, 'PLAYER.novaCd': 0.8, 'PLAYER.spellRadius': 1.25 },
    },
    'Life steal halved': { note: 'Emerald life steal in weapons and spellbooks at half strength.', knobs: { 'GEM_SPEC.emerald.w.lsteal': 0.5, 'GEM_SPEC.emerald.b.slsteal': 0.5 } },
    'Foes +20 % life': { note: 'Every foe type has 20 % more life.', knobs: Object.fromEntries(Object.keys(ENEMIES).map((k) => [`ENEMIES.${k}.hp`, 1.2])) },
  },
  elites: {
    'Volatile Swift': { affixes: ['volatile', 'swift'], type: 'warrior', title: '' },
    'Blinking Searer': { affixes: ['blinking', 'searing'], type: 'warrior', title: '' },
    'Stoneskin Packleader': { affixes: ['stoneskin', 'packleader'], type: 'swarmer', title: '' },
  },
  situations: {
    // the Unique bosses (ADR 0088), each in a chamber the size of the one it gets in a run
    ...Object.fromEntries(UNIQUE_IDS.map((id) => { const U = UNIQUES[id]; return [`Unique D${U.depth} ${U.name}`, { ...defaultSituation(), arena: { w: 17, h: 15, biome: { 2: 'forest', 4: 'cellar', 6: 'hell', 8: 'heaven' }[U.depth], pillars: [] }, depth: U.depth, hero: { x: 3, z: 7 }, foes: [{ unique: id, x: 11, z: 7 }] }]; })),
    'Depth 1 forest pack': {
      ...defaultSituation(), arena: { w: 26, h: 18, biome: 'forest', pillars: [] }, depth: 1, hero: { x: 4, z: 9 },
      foes: [{ type: 'swarmer', x: 17, z: 6 }, { type: 'swarmer', x: 18, z: 12 }, { type: 'warrior', x: 20, z: 9 }, { type: 'caster', x: 23, z: 5 }],
    },
    // Chris' case (2026-12-20, ADR 0049): a fresh Hunter shoots the casters first, then kites the elite
    'Depth 2 casters and elite': {
      ...defaultSituation(), arena: { w: 28, h: 20, biome: 'hell', pillars: [[14, 6], [14, 13]] }, depth: 2, hero: { x: 4, z: 10 },
      foes: [{ type: 'warrior', x: 19, z: 10, elite: { affixes: ['mighty'] } }, { type: 'caster', x: 23, z: 5 }, { type: 'caster', x: 24, z: 15 }, { type: 'swarmer', x: 18, z: 7 }],
    },
    'Depth 3 cellar elite': {
      ...defaultSituation(), arena: { w: 28, h: 20, biome: 'cellar', pillars: [[14, 6], [14, 13]] }, depth: 3, hero: { x: 4, z: 10 },
      foes: [{ type: 'warrior', x: 20, z: 10, elite: { template: 'Volatile Swift' } }, { type: 'swarmer', x: 18, z: 6 }, { type: 'swarmer', x: 18, z: 14 }, { type: 'caster', x: 24, z: 10 }],
    },
    'Volatile Dead horde': {
      ...defaultSituation(), arena: { w: 30, h: 22, biome: 'cellar', pillars: [] }, depth: 3, omens: ['volatile'], hero: { x: 5, z: 11 },
      foes: [
        { type: 'swarmer', x: 16, z: 8 }, { type: 'swarmer', x: 17, z: 11 }, { type: 'swarmer', x: 16, z: 14 }, { type: 'swarmer', x: 19, z: 9 },
        { type: 'swarmer', x: 19, z: 13 }, { type: 'warrior', x: 22, z: 8 }, { type: 'warrior', x: 22, z: 14 }, { type: 'brute', x: 25, z: 11 },
      ],
    },
    'Depth 5 hell gauntlet': {
      ...defaultSituation(), arena: { w: 32, h: 22, biome: 'hell', pillars: [[12, 7], [12, 15], [20, 7], [20, 15]] }, depth: 5, hero: { x: 4, z: 11 },
      foes: [
        { type: 'brute', x: 22, z: 11 }, { type: 'caster', x: 27, z: 6 }, { type: 'caster', x: 27, z: 16 }, { type: 'shade', x: 25, z: 11 },
        { type: 'warrior', x: 18, z: 9, elite: { affixes: ['mighty', 'regenerating'] } }, { type: 'swarmer', x: 17, z: 13 },
      ],
    },
    // a long, crowded fight where sustain matters: what life steal is worth (ADR 0046)
    'Depth 6 hell siege': {
      ...defaultSituation(), arena: { w: 34, h: 24, biome: 'hell', pillars: [[12, 8], [12, 16], [22, 8], [22, 16]] }, depth: 6, hero: { x: 4, z: 12 },
      foes: [
        { type: 'swarmer', x: 15, z: 10 }, { type: 'swarmer', x: 15, z: 14 }, { type: 'swarmer', x: 17, z: 12 }, { type: 'swarmer', x: 18, z: 6 },
        { type: 'swarmer', x: 18, z: 18 }, { type: 'warrior', x: 20, z: 10 }, { type: 'warrior', x: 20, z: 14 }, { type: 'warrior', x: 24, z: 12 },
        { type: 'brute', x: 26, z: 8 }, { type: 'brute', x: 26, z: 16 }, { type: 'caster', x: 30, z: 6 }, { type: 'caster', x: 30, z: 18 },
        { type: 'caster', x: 31, z: 12 }, { type: 'shade', x: 28, z: 12 },
        { type: 'warrior', x: 22, z: 4, elite: { affixes: ['mighty', 'swift'] } }, { type: 'brute', x: 22, z: 20, elite: { affixes: ['stoneskin', 'regenerating'] } },
      ],
    },
  },
};

// ---------------------------------------------------------------- comparing
// the mean of several results (one per seed)
const MEAN_KEYS = ['time', 'dealt', 'taken', 'healed', 'leeched', 'dps', 'dtps', 'kpm', 'apm', 'avoided'];
export function aggregate(results) {
  const n = results.length || 1, won = results.filter((r) => r.outcome === 'victory');
  const out = { runs: results.length, won: won.length, died: results.filter((r) => r.outcome === 'death').length };
  for (const k of MEAN_KEYS) out[k] = r2(results.reduce((s, r) => s + (r[k] || 0), 0) / n);
  out.hpLeft = won.length ? r2(won.reduce((s, r) => s + r.hp / r.maxHp, 0) / won.length) : 0; // share of life left in the fights won
  out.winTime = won.length ? r2(won.reduce((s, r) => s + r.time, 0) / won.length) : null;
  return out;
}
const seedList = (from, n) => Array.from({ length: Math.max(1, n | 0) }, (_, i) => (from + i) >>> 0);
// the same fight in several variants: [{ label, experiment?, character? }] -> [{ label, ...aggregate, results }]
export function compareVariants(spec, variants, n = 10) {
  const seeds = seedList(spec.seed ?? 1, n);
  return variants.map((v) => {
    const s = { ...spec, ...(v.character ? { character: v.character } : {}), ...('experiment' in v ? { experiment: v.experiment } : {}) };
    const results = seeds.map((seed) => ({ seed, ...runFight({ ...s, seed }).result }));
    return { label: v.label, ...aggregate(results), results };
  });
}
// with and without an experiment (the character's own if none is named)
export function compareExperiment(spec, experiment, n = 10) {
  const ch = resolve('characters', spec.character);
  const exp = experiment !== undefined ? experiment : (spec.experiment !== undefined ? spec.experiment : ch.experiment);
  const name = resolveExperiment(exp)?.name || 'no experiment';
  return compareVariants({ ...spec, character: ch }, [{ label: 'as it ships', experiment: null }, { label: name, experiment: exp || null }], n);
}
// a character of each path at the same level and gear level as this one (typical gear, the same number of
// level-up picks: its life picks, the rest as might), to compare the three paths in one situation
export function samePowerCharacters(chIn) {
  const ch = resolve('characters', chIn), picks = ch.picks || {};
  const il = ch.gear?.main?.il ?? ch.gear?.main?.item?.il ?? 1;
  const gemT = ch.gear?.main?.gems?.[0]?.t ?? ch.gear?.main?.item?.gems?.find?.((g) => g)?.t ?? 0;
  const total = Object.values(picks).reduce((a, b) => a + (+b || 0), 0), life = Math.min(total, +picks.life || 0);
  return Object.fromEntries(Object.keys(PATHS).map((path) => [path, {
    ...defaultCharacter(path), lvl: ch.lvl || 1, picks: { life, might: total - life }, gear: typicalGear(path, il, gemT),
    ...(ch.experiment ? { experiment: ch.experiment } : {}),
  }]));
}
export function comparePaths(spec, n = 10) {
  const chs = samePowerCharacters(spec.character);
  return compareVariants(spec, Object.entries(chs).map(([path, c]) => ({ label: PATHS[path].name, character: c })), n);
}

// ---------------------------------------------------------------- the programmatic interface
// Everything a script needs: the library, building and running fights, the last log. See tools/lab/README.md.
export function labApi(ui) {
  return {
    version: LAB.version,
    LAB, BOT_SKILL,
    catalogue,
    list: listLib, get: getLib, save: putLib, remove: deleteLib, exportLibrary: exportLib, importLibrary: importLib,
    defaultCharacter, defaultSituation, typicalGear, characterFromSave, randomSeed,
    heroCharacter: () => (G.player ? characterFromHero(G.player) : null),
    // run a fight headless (bot or replay) and return its log; the arena stays on screen afterwards
    run: (spec) => { const log = runFight(spec); ui?.refresh?.(); return log; },
    // the same fight for several seeds: a list of results ({ seed, ...result })
    runSeeds: (spec, seeds) => seeds.map((seed) => ({ seed, ...runFight({ ...spec, seed }).result })),
    setup: (spec) => { setupFight(spec); G.mode = 'lab'; const out = { hero: heroSheet(G.player), foes: G.enemies.map(describeFoe) }; restoreRunExperiment(); return out; },
    // start a fight on screen: driver 'human' to play it, 'bot' to watch, 'replay' with inputs
    watch: (spec) => ui?.startOnScreen ? ui.startOnScreen(spec) : startFight(spec),
    abort: () => { abortFight(); return fightLog(); },
    log: () => fightLog(),
    // experiments (js/tuning.js): the knobs, comparing with and without one, the three paths side by side
    knobs: (group) => Object.values(KNOBS).filter((k) => !group || k.group === group).map((k) => ({ ...k, now: knobValue(k.id) })),
    knobGroups: KNOB_GROUPS,
    experimentRows: (x) => experimentRows(resolveExperiment(x)),
    currentExperiment,
    compareExperiment: (spec, experiment, n = 10) => compareExperiment(spec, experiment, n),
    comparePaths: (spec, n = 10) => comparePaths(spec, n),
    compareVariants: (spec, variants, n = 10) => compareVariants(spec, variants, n),
    samePowerCharacters,
    state: () => (F ? { t: r2(F.t), step: F.step, ended: F.ended, outcome: F.outcome, hp: Math.round(G.player?.hp ?? 0), foes: G.enemies.filter((e) => !e.dead).length } : null),
  };
}
