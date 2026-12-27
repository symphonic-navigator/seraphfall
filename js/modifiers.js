// Seraphfall — random level modifiers ("Omens").
// Every depth rolls a few omens (curses, sometimes a blessing) so no two descents play the same.
// The rest of the game talks to this module through a handful of small hooks:
//   rollModifiers(L)        main.js loadLevel: pick this depth's omens
//   populateModifiers()     main.js loadLevel, after enemies spawned: extra spawns
//   applyModifierEnv()      main.js applyLighting: lighting (lights out) + stat refresh
//   updateModifiers(dt)     main.js updatePlay: timed effects (falling debris)
//   modEnemySpawn(e)        entities.js spawnEnemy: scale hp / damage / speed / attack rate
//   modEnemyKill(e)         entities.js killEnemy: explosions, splitting, life on kill
//   modDrops()              entities.js killEnemy: drop chance multipliers
//   modDealt() / modTaken() entities.js damageEnemy / damagePlayer: damage multipliers
//   modStats(s)             entities.js computeStats: player stat changes
//   keyOmen()               entities.js key pickup: one more omen stirs on the depth (ADR 0082)
//   endOmens()              entities.js updateBoss: the Archon's fight begins, every omen of depth 8 ends (ADR 0114)
//   setOmenRelight(fn)      main.js boot: how to rebuild the depth's lighting when an omen joins mid-depth
// All effects are off in town. Multipliers stack on top of the base tuning in data.js.
import { G } from './state.js';
import { foeSrc } from './recap.js';
import { rand, randi, pick, enemyDmgMul, omenT, SHRINES, RUN } from './data.js';
import { addTelegraph, spawnParticles, flashRing } from './gfx.js';
import { toast, showBanner } from './ui.js';
import { spawnEnemy, randomRoomSpot, damagePlayer, damageEnemy, alertEnemy, computeStats } from './entities.js';
import { sfx } from './audio.js';
import { trialOmens, trialDmgMul } from './trialmul.js';

// ---------------------------------------------------------------- catalogue
// kind: curse | boon | mixed. minL: first depth it can appear on. biomeName: per-biome flavour name.
// biome: the only biome it exists in (omenFits).
export const MODIFIERS = {
  volatile: { kind: 'curse', name: 'Volatile Dead', minL: 1, icon: '✹',
    desc: 'Slain enemies burst after a moment. The blast hurts you and their friends alike.' },
  // forest, cellars and hell are always this dark (BIOMES.lightsOut, ADR 0107); only heaven has a light to lose
  darkness: { kind: 'curse', name: 'Lights Out', minL: 7, biome: 'heaven', icon: '☾',
    desc: 'The light of heaven goes out. Only your own light shows the way.' },
  frenzy: { kind: 'curse', name: 'Frenzy', minL: 1, icon: '⚡',
    desc: 'Enemies move 30% faster and attack 30% more often.' },
  ironhide: { kind: 'curse', name: 'Ironhide', minL: 2, icon: '⛨',
    get desc() { return `Enemies have ${pctMore(ironhideMul())} more life, but drop loot 60% more often.`; } },
  horde: { kind: 'curse', name: 'The Horde', minL: 2, icon: '☠',
    desc: 'Every hall holds a pack of extra swarmers.' },
  brood: { kind: 'curse', name: 'Brood', minL: 3, icon: '❂',
    desc: 'Warriors and brutes split into swarmers when they die.' },
  debris: { kind: 'curse', name: 'Crumbling Vaults', minL: 2, icon: '☄',
    biomeName: { hell: 'Ember Rain', heaven: 'Wrath from Above' },
    desc: 'While you fight, things fall from above. Watch the ground. They hurt enemies too.' },
  bloodless: { kind: 'curse', name: 'Bloodless', minL: 2, icon: '♱',
    desc: 'Enemies drop no life orbs, but mana orbs are more common.' },
  // more of the depth's chests are mimics (mimic.js, MIMIC.nasty). The text only hints at it (Chris, 2026-12-23)
  nasty: { kind: 'curse', name: 'Nasty Surprise', minL: 2, icon: '☹',
    desc: 'Fortune smiles down here, with far too many teeth. Mind what you reach for.' },
  glass: { kind: 'mixed', name: 'Glass Cannon', minL: 1, icon: '◈',
    get desc() { return `You deal ${pctMore(GLASS.dealt)} more damage and take ${pctMore(GLASS.taken)} more. Blows above the depth's average add less, the harder they are.`; } },
  bloodthirst: { kind: 'boon', name: 'Bloodthirst', minL: 1, icon: '♥',
    desc: 'Every kill restores 4% of your life.' },
  arcane: { kind: 'boon', name: 'Arcane Tide', minL: 1, icon: '✧',
    desc: 'Mana flows: triple mana regeneration, spells and heals cost 40% less.' },
  haste: { kind: 'boon', name: 'Quicksilver', minL: 1, icon: '➶',
    desc: 'You move 20% faster and dodge far more often.' },
  hoard: { kind: 'boon', name: 'Treasure Hoard', minL: 1, icon: '◆',
    desc: 'Enemies drop items two and a half times as often. Other omens add no more loot on top.' },
};
// Glass Cannon's two multipliers (tunable in experiments, ADR 0037). Chris tried taken x2.25 on 2026-12-20 and
// went back to x1.5: with the general difficulty raised it was far too punishing.
// taken holds in full up to an average blow of the depth; above it the bonus stays what an average blow adds, so its share
// fades (x2 the average: +25 %) while a harder blow always stays the harder one (Chris, 2026-12-24, ADR 0093).
// avg: that average before the depth's scaling, about a warrior's strike (13.9 to 11.8 on depths 1-5 of his run)
// Ironhide: foe life x (1.5 until 2026-12-24: twice, on depths 4 and 7, Chris found foes too tough while it was on, ADR 0093).
// Per difficulty: Nightmare 1.15 since 2026-12-27, where every foe is long-lived already (ADR 0139)
export const IRONHIDE = [1.3, 1.15, 1.3];
export const ironhideMul = () => IRONHIDE[RUN.tier] ?? IRONHIDE[0];
export const GLASS = { dealt: 1.5, taken: 1.5, avg: 13 };
const pctMore = (m) => `${Math.round((m - 1) * 100)}%`;
// can this omen hold in this biome at all?
export const omenFits = (id, biome = G.biome) => !!MODIFIERS[id] && (!MODIFIERS[id].biome || MODIFIERS[id].biome === biome?.id);
// pairs that never roll together
const CLASH = [['bloodless', 'bloodthirst']];

// ---------------------------------------------------------------- state
const active = () => G.mods && G.zone !== 'town';
// an omen holds when the depth rolled it, or while an omen fountain's minute runs on the hero (ADR 0085)
export const hasMod = (id) => !!(active() && (G.mods.includes(id) || omenT(G.player, id) > 0));
// omens from fountains still running on the hero, not already rolled for the depth: [id, seconds left]
export const timedOmens = () => (active() ? Object.keys(SHRINES.omen.pool).filter((k) => omenT(G.player, k) > 0 && !G.mods.includes(k)).map((k) => [k, omenT(G.player, k)]) : []);
export const modName = (id) => MODIFIERS[id].biomeName?.[G.biome?.id] ?? MODIFIERS[id].name;

// ?mods=volatile,frenzy forces omens on every depth, ?mods=off disables them
const forced = (() => {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search).get('mods');
  if (q == null) return null;
  if (q === 'off' || q === 'none' || q === '') return [];
  return q.split(',').map((s) => s.trim()).filter((s) => MODIFIERS[s]);
})();

// G.modsRolled keeps what the dice gave, so a Depth Trial that picks its own omens can go back to the roll
export function rollModifiers(L, isBoss) {
  G.modT = 0; G.modNew = null; G.modsEnded = null;
  G.mods = rolled(L, isBoss); G.modsRolled = [...G.mods];
  // a Depth Trial's omens, or the set a dev run chose for this depth (runtools.js, ADR 0087)
  const fixed = trialOmens() || (!G.trial && !G.lab ? G.levelBuild?.om : null);
  if (fixed) G.mods = fixed.filter((k) => omenFits(k));
  if (omensOver()) G.mods = [];
  return G.mods;
}
function rolled(L, isBoss) {
  if (forced) return forced.filter((k) => omenFits(k));
  if (isBoss && !G.levelBuild?.d8) return []; // the Archon's depth had no omens before ADR 0114: one built then keeps none
  // depth 1: one omen, depths 2-4: one or two, from 5: two curses; often a blessing on top
  const curses = L <= 1 ? 1 : L <= 4 ? (Math.random() < 0.45 ? 2 : 1) : 2;
  const boon = L <= 1 ? Math.random() < 0.35 : Math.random() < (curses >= 2 ? 0.65 : 0.4);
  // Lights Out used to be drawn from depth 2 on in every biome: a depth built before ADR 0107 (a save, a depth walked
  // back to) must still draw as it did then, or its other omens and its foes would change
  const inPool = (k) => (k === 'darkness' && !G.levelBuild?.dark ? L >= 2 : MODIFIERS[k].minL <= L && omenFits(k));
  const pool = (kinds) => Object.keys(MODIFIERS).filter((k) => kinds.includes(MODIFIERS[k].kind) && inPool(k)
    // a depth built before this omen existed (a save, a depth walked back to) must roll as it did then
    && (k !== 'nasty' || !!G.levelBuild?.nasty));
  const out = [];
  const clashes = (k) => CLASH.some((pair) => pair.includes(k) && pair.some((o) => o !== k && out.includes(o)));
  const take = (list) => {
    const c = list.filter((k) => !out.includes(k) && !clashes(k));
    if (c.length) out.push(pick(c));
  };
  for (let i = 0; i < curses; i++) take(pool(['curse', 'mixed']));
  if (boon) take(pool(['boon']));
  return out.filter((k) => omenFits(k)); // an old depth may have drawn Lights Out where it is dark anyway
}
export function setModifiers(ids, fresh = null) { G.mods = omensOver() ? [] : ids.filter((k) => omenFits(k)); G.modT = 0; G.modNew = fresh && G.mods.includes(fresh) ? fresh : null; }

// ---------------------------------------------------------------- environment & stats
// Lights out: forest, cellars and hell always (Chris, 2026-12-24, ADR 0107), heaven under its omen, never the town
const lightsOut = () => G.zone !== 'town' && (!!G.biome?.lightsOut || hasMod('darkness'));
const DARK = { hemi: 0.07, sun: 0.04, plight: 2.1, dist: 15, fogNear: 18, fogFar: 28 };
let base = null;
export function applyModifierEnv() {
  // remember the default light radius / fog the first time we see them
  if (!base) base = { dist: G.plight.distance, fogNear: G.scene.fog.near, fogFar: G.scene.fog.far };
  G.plight.distance = base.dist; G.scene.fog.near = base.fogNear; G.scene.fog.far = base.fogFar;
  if (lightsOut()) {
    G.hemi.intensity *= DARK.hemi; G.sun.intensity *= DARK.sun; G.plight.intensity *= DARK.plight;
    G.plight.distance = DARK.dist; G.scene.fog.near = DARK.fogNear; G.scene.fog.far = DARK.fogFar;
    darkSky();
  }
  if (G.player) computeStats();
  renderModChips();
}
function darkSky() { G.skyDim = 1; } // backdrop.js dims the sky and the fog

export function modStats(s) {
  if (hasMod('arcane')) { s.manaRegen *= 3; s.spellCost = Math.round(s.spellCost * 0.6); s.healCost = Math.round(s.healCost * 0.6); }
  if (hasMod('haste')) { s.speed *= 1.2; s.dodgeCd *= 0.55; }
}

// ---------------------------------------------------------------- enemies
export function modEnemySpawn(e) {
  if (!active() || e.isBoss) return;
  if (hasMod('frenzy')) frenzied(e, true);
  if (hasMod('ironhide')) { e.hp = Math.round(e.hp * ironhideMul()); e._ironhide = true; } // before spawnEnemy copies it to maxHp
}
// Frenzy and Ironhide sit on the foe itself; the marks let them be put on and taken off again
function frenzied(e, on) { const k = on ? 1 : -1; e.speed *= 1.3 ** k; e.cdMul = (e.cdMul ?? 1) * 0.7 ** k; e._frenzy = on; }
function ironhided(e, on) { const k = on ? ironhideMul() : 1 / ironhideMul(); e.hp = Math.max(1, Math.round(e.hp * k)); e.maxHp = Math.max(1, Math.round(e.maxHp * k)); e._ironhide = on; }
// a normal run's foes follow the depth's omens as they stand now: chosen in the playtest tools, or restored from a save
export function syncOmenFoes() {
  if (!active() || G.trial || G.lab) return;
  const f = G.mods.includes('frenzy'), i = G.mods.includes('ironhide');
  for (const e of G.enemies) {
    if (e.dead || e.isBoss) continue;
    if (!!e._frenzy !== f) frenzied(e, f);
    if (!!e._ironhide !== i) ironhided(e, i);
  }
}
// loot omens don't pile up: together they never drop more than Treasure Hoard alone (ADR 0118)
export const OMEN_LOOT_CAP = 2.5;
export function modDrops() {
  const d = { hp: 1, mana: 1, item: 1 };
  if (!active()) return d;
  if (hasMod('bloodless')) { d.hp = 0; d.mana = 1.5; }
  if (hasMod('ironhide')) d.item *= 1.6;
  if (hasMod('hoard')) d.item *= 2.5;
  d.item = Math.min(d.item, OMEN_LOOT_CAP);
  return d;
}
export const modDealt = () => (hasMod('glass') ? GLASS.dealt : 1);
// raw: the blow before armor, depth tuning included
export const glassAvg = () => GLASS.avg * enemyDmgMul(G.level) * RUN.diff.dmg * trialDmgMul(null);
export const glassTaken = (raw, avg) => 1 + (GLASS.taken - 1) * (raw > avg ? avg / raw : 1);
export const modTaken = (raw = 0) => (hasMod('glass') ? glassTaken(raw, glassAvg()) : 1);

export function modEnemyKill(e) {
  if (!active() || e.isBoss) return;
  const p = G.player;
  if (hasMod('bloodthirst') && !p.dead) {
    const a = Math.max(1, Math.round(p.stats.maxHp * 0.04));
    p.hp = Math.min(p.stats.maxHp, p.hp + a);
  }
  if (hasMod('brood') && (e.type === 'warrior' || e.type === 'brute') && !e.broodling && !e.mimic) {
    const n = e.type === 'brute' ? 3 : 2;
    const room = G.map.rooms[e.room] || null;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
      const s = spawnEnemy('swarmer', e.pos.x + Math.sin(a) * 0.5, e.pos.z + Math.cos(a) * 0.5, room, G.biome.id, G.level);
      s.broodling = true; s.name = `${s.name} Spawn`; s.model.group.scale.setScalar(0.75); s.r *= 0.75;
      s.hp = s.maxHp = Math.max(1, Math.round(s.hp * 0.6));
      s.kbx = Math.sin(a) * 5; s.kbz = Math.cos(a) * 5;
      alertEnemy(s, false, 0.25);
    }
    spawnParticles(e.pos.x, 0.6, e.pos.z, 26, [0x6a8a3a, 0xc0d070, 0x2a3a10], { speed: 5, up: 3, life: 0.7 });
  }
  if (hasMod('volatile')) volatileBurst(e);
}

// Volatile Dead's death burst (tunable in experiments, ADR 0037): damage before the depth's damage scaling, a
// brute's bigger burst, the radius, and how much harder the blast hits the dead foe's friends than the hero
export const VOLATILE = { dmg: 13, brute: 1.4, r: 2.2, rBrute: 3, foes: 1.6 };

function volatileBurst(e) {
  const V = VOLATILE, x = e.pos.x, z = e.pos.z, r = e.type === 'brute' ? V.rBrute : V.r;
  const dmg = V.dmg * enemyDmgMul(G.level) * (e.type === 'brute' ? V.brute : 1);
  addTelegraph({
    omen: true, shape: 'circle', x, z, r, dur: 0.75, color: 0xff7a1a,
    onFire: () => blast(x, z, r, dmg, [0xff9a30, 0xffe070, 0xff3a10], 0xffa040, foeSrc(e, 'Death burst (Volatile omen)'), V.foes),
  });
}

function blast(x, z, r, dmg, colors, ring, src, foeMul = 1.6) {
  if (G.zone === 'town') return;
  spawnParticles(x, 0.5, z, 36, colors, { speed: 7, up: 4, life: 0.6 });
  flashRing(x, z, r, ring, 0.4);
  G.shake = Math.max(G.shake, 0.3); sfx('slam');
  const p = G.player;
  if (!p.dead && Math.hypot(p.pos.x - x, p.pos.z - z) <= r + p.r * 0.5) damagePlayer(dmg, x, z, src);
  for (const o of [...G.enemies]) {
    if (o.dead || o.isBoss) continue;
    if (Math.hypot(o.pos.x - x, o.pos.z - z) <= r + o.r) damageEnemy(o, dmg * foeMul, 'myth', { kb: 5, fromX: x, fromZ: z, noMod: true, by: 'omen', skill: src?.what || 'blast' });
  }
}

// ---------------------------------------------------------------- extra spawns
export function populateModifiers() {
  if (!hasMod('horde')) return;
  for (const r of G.map.rooms) if (!r.start && !r.boss && r.enemies.length) hordePack(r);
}
// a pack of extra swarmers for one hall; `away` keeps them off the hero's heels (an omen that joins mid-depth)
function hordePack(r, away = 0) {
  const n = randi(2, 3) + Math.floor(G.level / 3), p = G.player;
  for (let i = 0; i < n; i++) {
    const pos = randomRoomSpot(r, 1.2); if (!pos) continue;
    if (away && Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) < away) continue;
    spawnEnemy('swarmer', pos.x, pos.z, r, G.biome.id, G.level);
  }
}

// ---------------------------------------------------------------- the key's omen (ADR 0082)
// Chris (2026-12-21): taking the keybearer's key stirs one more omen on the depth. Any omen of the depth's pool
// (curse, blessing or mixed, minL and the clash pairs respected), never one already active. The hero is told
// loudly: a banner with the omen and what it does, a toast, a ring and a sound, and its HUD chip is marked NEW
// until the depth is left. Depths whose omens are fixed (a Depth Trial that picked them, ?mods=) stay as they are.
let relight = null;
export function setOmenRelight(fn) { relight = fn; }
export const OMEN_COLOR = { curse: 0xff6a4a, boon: 0xf2c048, mixed: 0xc35cff };
export function keyOmen() {
  if (!active() || forced || trialOmens() || omensOver() || (G.map?.isBoss && !G.levelBuild?.d8)) return null;
  const now = G.mods;
  const clashes = (k) => CLASH.some((pair) => pair.includes(k) && pair.some((o) => o !== k && now.includes(o)));
  const pool = Object.keys(MODIFIERS).filter((k) => MODIFIERS[k].minL <= G.level && omenFits(k) && !now.includes(k) && !clashes(k));
  if (!pool.length) return null;
  const id = pick(pool), m = MODIFIERS[id];
  G.mods = [...now, id]; G.modNew = id;
  catchUp(id);
  if (relight) relight(); else applyModifierEnv(); // lighting (Lights Out), hero stats, HUD chips
  const p = G.player;
  flashRing(p.pos.x, p.pos.z, 3.2, OMEN_COLOR[m.kind], 0.7);
  spawnParticles(p.pos.x, 1, p.pos.z, 30, [OMEN_COLOR[m.kind], 0xffffff], { speed: 4, up: 3, life: 0.8 });
  sfx('choirInhale');
  showBanner('The key stirs an omen', `${m.icon} ${modName(id)}: ${m.desc}`);
  toast(`New omen: ${m.icon} ${modName(id)}`, m.kind === 'boon' ? 'gold' : 'warn');
  return id;
}
// foes already on the depth were built without the new omen: give them what modEnemySpawn would have
function catchUp(id) {
  const alive = G.enemies.filter((e) => !e.dead && !e.isBoss);
  if (id === 'frenzy') for (const e of alive) if (!e._frenzy) frenzied(e, true);
  if (id === 'ironhide') for (const e of alive) if (!e._ironhide) ironhided(e, true);
  if (id === 'horde') {
    const rooms = new Set(alive.map((e) => e.room).filter((r) => r != null));
    for (const ri of rooms) { const r = G.map.rooms[ri]; if (r && !r.start && !r.boss) hordePack(r, 8); }
  }
}

// ---------------------------------------------------------------- the Archon ends them (ADR 0114)
// Chris (2026-12-24): depth 8 has omens like every other depth, and all of them are gone when the Archon's fight
// begins, so that fight is the same for everybody. Nothing of an omen may reach into it: foes lose Frenzy and
// Ironhide again (keeping their share of life), marks an omen has already put on the floor go out, a fountain's
// minute carried in from depth 7 ends, and light and hero stats are built anew. Foes an omen brought (The Horde,
// Brood) and mimics already standing there stay what they are. They do not come back on this depth: saved as no omens.
export const omensOver = () => !!(G.map?.isBoss && G.bossActive && !G.lab);
export function endOmens() {
  if (!active() || G.lab) return [];
  const p = G.player, timed = timedOmens().map(([k]) => k), ended = [...G.mods, ...timed];
  if (!ended.length) return ended;
  const names = ended.map(modName), el = typeof document !== 'undefined' && document.getElementById('mods'), chips = el ? el.innerHTML : '';
  G.modsEnded = [...G.mods]; // a Depth Trial's record names the omens its depth had
  G.mods = []; G.modNew = null; G.modT = 0;
  if (p.boost) for (const k in p.boost) p.boost[k] = 0;
  for (const e of G.enemies) {
    if (e.dead || e.isBoss) continue;
    if (e._frenzy) frenzied(e, false);
    if (e._ironhide) ironhided(e, false);
  }
  for (const t of G.telegraphs) if (t.omen) t.dead = true;
  if (relight) relight(); else applyModifierEnv();
  // the hero sees them go: the chips burn away, a ring and a line say so (the banner belongs to the Archon)
  if (chips) {
    el.innerHTML = chips; el.classList.add('over');
    setTimeout(() => { el.classList.remove('over'); renderModChips(); }, 3500);
  }
  flashRing(p.pos.x, p.pos.z, 4, 0xfff2c0, 0.9);
  spawnParticles(p.pos.x, 1, p.pos.z, 30, [0xffffff, 0xfff2a0, 0xd040ff], { speed: 4, up: 4, life: 1 });
  sfx('choirInhale');
  toast(`The Archon silences every omen: ${names.join(', ')}`, 'boss');
  return ended;
}

// ---------------------------------------------------------------- per-frame effects
const DEBRIS = {
  cellar: { color: 0xc8a070, parts: [0x8a6a50, 0xd0b090, 0x5a4a3a], ring: 0xd0b090 },
  hell: { color: 0xff5a1a, parts: [0xff9a30, 0xffe070, 0xff3a10], ring: 0xff7a30 },
  heaven: { color: 0xd060ff, parts: [0xffffff, 0xfff2a0, 0xd040ff], ring: 0xfff2a0 },
};
export function updateModifiers(dt) {
  if (!active()) return;
  if (hasMod('darkness') && G.biome.id === 'heaven') darkSky(); // heaven recolours its sky every frame
  if (hasMod('debris')) {
    const p = G.player;
    const fighting = !p.dead && G.enemies.some((e) => e.active && !e.dead && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 13);
    if (!fighting) { G.modT = Math.min(G.modT ?? 0, 1); return; }
    G.modT = (G.modT ?? 0) - dt;
    if (G.modT > 0) return;
    G.modT = rand(1.6, 2.6) - Math.min(0.6, G.level * 0.06);
    const look = DEBRIS[G.biome.id] || DEBRIS.cellar;
    const dmg = 12 * enemyDmgMul(G.level);
    const n = G.level >= 5 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      // first strike leads the player a little, others land nearby
      const lead = i === 0 ? 0.6 : 0;
      const x = p.pos.x + Math.sin(p.face) * lead + (i ? rand(-3, 3) : rand(-0.6, 0.6));
      const z = p.pos.z + Math.cos(p.face) * lead + (i ? rand(-3, 3) : rand(-0.6, 0.6));
      addTelegraph({ omen: true, shape: 'circle', x, z, r: 1.6, dur: 1.15, color: look.color, onFire: () => blast(x, z, 1.6, dmg, look.parts, look.ring, { who: 'Falling debris', what: 'Debris omen' }) });
    }
  }
}

// ---------------------------------------------------------------- HUD
export function renderModChips() {
  const el = typeof document !== 'undefined' && document.getElementById('mods');
  if (!el) return;
  const list = active() ? G.mods : [];
  el.innerHTML = list.map((k) => {
    const m = MODIFIERS[k], fresh = k === G.modNew;
    return `<span class="mod ${m.kind}${fresh ? ' new' : ''}" title="${fresh ? 'Stirred by the key. ' : ''}${m.desc}">${m.icon} ${modName(k)}${fresh ? '<b>new</b>' : ''}</span>`;
  }).join('') + timedOmens().map(([k]) => {
    // an omen fountain's omen (ADR 0085): the chip carries a bar that shrinks over its minute (updateOmenChips)
    const m = MODIFIERS[k], c = '#' + SHRINES.omen.pool[k].toString(16).padStart(6, '0');
    return `<span class="mod boon timed" data-omen="${k}" style="--oc:${c}" title="${m.desc}">${m.icon} ${modName(k)}<i class="ob"><i></i></i></span>`;
  }).join('');
  el.dataset.timed = timedOmens().map(([k]) => k).join(',');
}
// every frame: the fountain omens' bars shrink, blink in the last seconds; a chip comes or goes -> re-render
export function updateOmenChips() {
  const el = typeof document !== 'undefined' && document.getElementById('mods');
  if (!el) return;
  const now = timedOmens();
  if (now.map(([k]) => k).join(',') !== (el.dataset.timed || '')) { renderModChips(); return; }
  const O = SHRINES.omen;
  for (const [k, t] of now) {
    const chip = el.querySelector(`[data-omen="${k}"]`); if (!chip) continue;
    chip.querySelector('.ob > i').style.width = `${(t / O.t * 100).toFixed(1)}%`;
    chip.classList.toggle('ending', t <= O.blink);
  }
}
// short line for the level banner
export const modSummary = () => (active() && G.mods.length ? G.mods.map(modName).join(' · ') : '');
export const modDescriptions = () => (active() ? G.mods.map((k) => ({ kind: MODIFIERS[k].kind, text: `${modName(k)}${k === G.modNew ? ' (new, stirred by the key)' : ''}: ${MODIFIERS[k].desc}` })) : []);
