// Unique bosses (ADR 0088): twelve optional foes, three for each of the depths 2, 4, 6 and 8, a tier above the Uber
// Elites. Each has a gimmick of its own, two phases and a line to say; the bar at the top of the screen names the
// gimmick, because we never hide from the player what they can do.
//
// They are released depth by depth, once Chris has balanced one (UNIQUE.released). The others appear only through the
// playtest tools (F7), the debug menu and the Balancing Lab. The draw: drawUnique() gives every depth one of its three, and never one this hero has already met on that depth in an
// earlier difficulty, so Normal + Nightmare + Judgement show all twelve.
//
// How a fight is written: a boss is an ordinary entry of G.enemies with `unique: id`; entities.js hands it to
// stepUnique() instead of the common AI. Its moves are a generator (`script`) that yields the seconds to wait (nothing
// = one frame); `tick` runs every frame beside it for what goes on in parallel (meters, candles, orbiting lanterns).
// Things the player can shoot (hearts, lanterns, cradles) are small G.enemies entries with `prop: true`. Shockwaves,
// pools and the shrinking edge of an arena are hazards (HZ) that live and die with the fight.
import * as THREE from 'three';
import { G } from './state.js';
import { RUN, enemyHpMul, enemyDmgMul, ENEMIES, SKINS, pick, rand, clamp, rollLoot, lootLevel, makeGem, makeLegendaryGem, legendaryTierFor, altarGemCap, gemTopTier } from './data.js';
import { freeAt, moveCircle, lineClear, flowStep } from './dungeon.js';
import { addTelegraph, telegraphCovers, spawnParticles, flashRing, slashArc, FX } from './gfx.js';
import { spawnEnemy, spawnProj, spawnPickup, damagePlayer, damageEnemy, interruptAttack, flashStep, barStep, computeStats } from './entities.js';
import { hasRig, loadRig, makeRiggedModel, updateRig } from './rigged.js';
import { squashEnemy, shake } from './juice.js';
import { foeSrc } from './recap.js';
import { showBanner, toast, dmgNum } from './ui.js';
import { sfx, setTrack, currentTrack } from './audio.js';
import { CL, logEvent, foeId } from './combatlog.js';
import { DEV } from './dev.js';
import { PROPS, ringMesh, discMesh, edgeMesh, gapMesh, lineMesh, echoMesh, standIn, emberRing, dispose, drawBar, fetchBossProps } from './uniquefx.js';

// ---------------------------------------------------------------- the switch, loot and shared numbers
export const UNIQUE = {
  released: [2, 4, 6, 8], // depths where every run meets one of its three; all out since 2026-12-26 (Chris)
  ready: [],           // tuned, waiting for his word: F7 can play them as if they were released
  // Legendary gems (Chris, 2026-12-22, ADR 0090): one or two of a difficulty's four bosses carry one, drawn hidden when
  // the difficulty starts. The others drop a sure normal gem of the best tier. Whoever fells all four has a chance of
  // one more from the last, so counting what has dropped never tells that the last boss is not worth it.
  // Good karma (Chris, 2026-12-24, ADR 0115): that extra one is likelier for a hero who has found at most `lean`
  // legendaries on this difficulty (elites and bosses, not Corvin's). Never certain, never impossible.
  legendary: { two: 0.5, last: 0.2, lastLean: 0.6, lean: 1 }, // two: chance that two carry one, else one; last / lastLean: chance of the extra one
  items: 3,            // items, rolled one depth deeper
  wake: 9,             // metres at which it notices the hero
  leaveFor: 4,         // seconds outside its lair before it gives up and walks home
  heal: 0.05,          // share of its life it regains per second while the hero is gone
  phase2: 0.5,         // life share at which the second phase starts
  // life and damage factors per difficulty and depth: a hero comes back to depth 2 of Nightmare with the gear of depth 8,
  // so the early bosses need more than the difficulty adds. Fitted like the table below (tools/curve/uniques.mjs --tier)
  tiers: [
    {},
    { 2: [2.6, 1.52], 4: [1.8, 1.3], 6: [1.0, 1.0], 8: [1, 1] }, // Nightmare's 2 and 6 lowered in ADR 0130
    { 2: [3.6, 1.67], 4: [2.27, 1.4], 6: [1.2, 1.01], 8: [1.15, 1.03] }, // Nightmare's fights for Judgement's planned hero (ADR 0147)
  ],
  // on top of `tiers`, life and damage of single bosses per difficulty, from Chris' fights (ADR 0138)
  single: [
    {},
    { sexton: [0.85, 1.25], moth: [1, 1.15] },
    { sexton: [0.85, 1.25], moth: [1, 1.15] },
  ],
};
export const UNIQUE_DEPTHS = [2, 4, 6, 8];

// hp: life at threat 1 on Normal (times enemyHpMul and the difficulty, like every foe); dmg: its plain hit, the same way.
// Every other number belongs to the boss's own moves. All of them are Lab knobs (tuning.js, group "Uniques").
export const UNIQUES = {
  sexton: { depth: 2, name: 'Old Mattock, the Sexton', epithet: 'Gravedigger of both sides', quote: 'Another one for the garden!', height: 2.5, r: 0.7, look: [0x5a4a34, 0x8a8a94, 0xffb040],
    hp: 2100, dmg: 21.5, speed: 2.7, lanternHp: 0.09, blindFor: 8, blindTaken: 1.35, blindDealt: 1.15, burst: 1.5, tell: 0.8, dead: 2, cap: 6, ring: 6.5 },
  rootwife: { depth: 2, name: 'The Rootwife', epithet: 'Mother of the Hollow', quote: 'Stay. Everyone stays.', height: 3.0, r: 0.85, look: [0x4a3626, 0xa8a8a0, 0xff9a2a],
    hp: 1850, dmg: 33, speed: 3.3, heartHp: 0.2, lash: 1.1, hold: 0.8, wireHold: 1, pods: 2, cap: 6 },
  moth: { depth: 2, name: 'The Moth Bride', epithet: 'Left at the altar', quote: 'You came. You came after all.', height: 2.5, r: 0.6, look: [0xe8e0d4, 0x3a3030, 0xffd890],
    hp: 1100, dmg: 29, speed: 3.6, candles: 5, light: 4, darkTaken: 0.25, dive: 1.25, dives: [1, 2], lead: 0.3, dust: 0.55, moths: [3, 5], snuff: 2, darkHeal: 0.012 },
  bell: { depth: 4, name: 'The Bellfounder', epithet: 'Who rang for them', quote: 'Listen! They’re answering!', height: 2.7, r: 0.95, look: [0x4a4448, 0xa07868, 0xff6a1a],
    hp: 4150, dmg: 21, speed: 2.1, heatFor: 24, cool: 4.5, coolTaken: 1.8, ringDmg: 0.9, ringSpeed: 6.2, gap: 1.5, second: 0.75, hammer: 1.4 },
  abbot: { depth: 4, name: 'The Tallow Abbot', epithet: 'Keeper of the vigil', quote: 'Burn with me. It’s warm.', height: 2.9, r: 1.0, look: [0x4a3020, 0xf0d8a0, 0xffb030],
    hp: 3700, dmg: 32, speed: 1.7, wickHp: 0.07, douse: 3, relight: 8, dousedTaken: 1.35, poolR: 1.9, slow: 0.55, burn: 0.45, burnFor: 4, feed: 0.012, effigies: 2, effigyHp: 1.4 },
  tithe: { depth: 4, name: 'The Tithe-Taker', epithet: 'Everything is owed', quote: 'Everything is owed.', height: 2.6, r: 0.55, look: [0x1c1a20, 0xb8a8b8, 0xffd24a],
    hp: 2400, dmg: 10.2, speed: 3.0, maxTithe: 3, perGem: 0.08, debtorHp: 0.05, back: 14, lunges2: 2, rest2: 2.2, lunge: 1.3, scales: 1.6 },
  concord: { depth: 6, name: 'Sister Concord', epithet: 'The Stitched Saint', quote: 'Heaven and hell. One cloth.', height: 2.7, r: 0.7, look: [0xe8e0d0, 0xd8b0a0, 0xff3a3a],
    hp: 4950, dmg: 26, speed: 2.3, turn: 6, mend: 8, mendTo: 0.5, beam: 1.4, cone: 1.3, seam: 0.8, seamTurn: 0.55 },
  warden: { depth: 6, name: 'Warden Halter', epithet: 'The Lampkeeper', quote: 'Mind the lights. They bite.', height: 2.9, r: 0.95, look: [0x3a3438, 0x5a5058, 0xff7a1a],
    hp: 10440, dmg: 28, speed: 2.1, lanterns: 4, lanternHp: 0.035, relight: 12, sweep: 1.2, hook: 0.7, slam: 1.5, angelHp: 1.2, bite: 0.012, pool: 0.4 },
  pilgrim: { depth: 6, name: 'The Ashen Pilgrim', epithet: 'A thousand years on its knees', quote: 'Let me through. Just let me through.', height: 2.8, r: 0.9, look: [0x5a5048, 0x8a8a90, 0xffd060],
    hp: 3950, dmg: 32, speed: 1.75, stagger: 0.7, reach: [0.25, 0.2, 0.15, 0.1], aura: 6, auraTaken: 0.75, sweep: 1.4, bomb: 1.2, bombs: 3, bolt: 0.7 },
  recorder: { depth: 8, name: 'The Recording Angel', epithet: 'It is written', quote: 'It is written. All of it.', height: 3.0, r: 0.8, look: [0xf0ece0, 0xf8f4ee, 0xffe08a],
    hp: 4400, dmg: 30, speed: 2.2, delay: 4, echoShot: 0.6, echoEvery: 0.45, trail: 0.3, trailStep: 1, trailR: 0.62, trailFor: [3.5, 4.5], quill: 0.7, ringDmg: 0.9, ringShots: 20 },
  nurse: { depth: 8, name: 'The Lullaby Nurse', epithet: 'Hush now', quote: 'Hush now. Hush.', height: 2.8, r: 0.65, look: [0xf4f0f4, 0xf8f4f4, 0xff9ad8],
    hp: 3800, dmg: 35, speed: 2.3, fill: 0.2, drain: 0.5, still: 1.3, sleep: 2, lull: 0.75, lullR: 2.2, lullFor: 7, lulls: [2, 3], hatch: 6, cradleHp: 0.03, note: 0.6, slap: 1.4, cap: 5 },
  herald: { depth: 8, name: 'The Last Herald', epithet: 'Who blows the end', quote: '', height: 3.3, r: 0.95, look: [0x2a2030, 0xd8d0b8, 0xffd060],
    hp: 5000, dmg: 26, speed: 2.0, blast: 1.2, push: 20, half: 0.42, step: 1.2, min: 5.5, fall: 1, feather: 0.65, bounce: 0.9, regrow: 16, breachFor: [6, 9] },
};
export const UNIQUE_IDS = Object.keys(UNIQUES);
export const uniquesFor = (L) => UNIQUE_IDS.filter((id) => UNIQUES[id].depth === L);
export const uniqueLabel = (id) => UNIQUES[id]?.name || id;
export const rigOf = (id) => `unique_${id}`;

// ---------------------------------------------------------------- which one a depth gets
// seen: { depth: [ids met there in the earlier difficulties] }. Pure, so a test can walk a whole three-tier run.
export function drawUnique(seen, depth, rng = Math.random) {
  const pool = uniquesFor(depth); if (!pool.length) return null;
  const left = pool.filter((id) => !(seen?.[depth] || []).includes(id));
  const from = left.length ? left : pool;
  return from[Math.floor(rng() * from.length) % from.length];
}
// Which of a difficulty's bosses carry a legendary gem: { on: [depths], last: 0-1, the roll for one more from the fourth one slain (lastPays) }.
// Pure like drawUnique.
export function drawLegendaries(rng = Math.random, C = UNIQUE.legendary) {
  const left = [...UNIQUE_DEPTHS], on = [];
  for (let n = rng() < C.two ? 2 : 1; n > 0; n--) on.push(left.splice(Math.floor(rng() * left.length) % left.length, 1)[0]);
  return { on: on.sort((a, b) => a - b), last: rng() };
}
// Does the fourth boss slain drop one more? `found`: legendaries found on this difficulty, that boss's own included.
export const lastPays = (draw, found, C = UNIQUE.legendary) => draw.last < (found <= C.lean ? C.lastLean : C.last);
// The run's draws happen while a depth is built, when Math.random is the depth's own seeded stream (save.js): they bring
// their own dice, or the depth would come out differently when a reload builds it again without drawing.
const dice = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
// a dev-mode browser can play with the draw on before the release (F7 panel)
const DRAW_KEY = 'seraphfall.uniques';
const drawFlag = () => { try { return DEV ? localStorage.getItem(DRAW_KEY) : null; } catch (e) { return null; } };
export const uniqueDrawMode = () => ({ 1: 'all', ready: 'ready' })[drawFlag()] || 'off';
// the depths that draw a boss in this run
export function uniqueDepths() {
  const m = uniqueDrawMode();
  return UNIQUE_DEPTHS.filter((d) => m === 'all' || UNIQUE.released.includes(d) || (m === 'ready' && UNIQUE.ready.includes(d)));
}
// With a depth: does it draw one? Without: do all four? What belongs to the finished set (the elites' lower legendary
// chances, ADR 0090) waits for all four, or players would get too few while only some depths are out.
export const uniqueDrawOn = (L) => (L === undefined ? uniqueDepths().length === UNIQUE_DEPTHS.length : uniqueDepths().includes(L));
// on: true = all four depths, 'ready' = those ready for release, false = as shipped
export function setUniqueDraw(on) { try { if (on) localStorage.setItem(DRAW_KEY, on === 'ready' ? 'ready' : '1'); else localStorage.removeItem(DRAW_KEY); } catch (e) { /* no storage */ } }
// The run keeps what it drew: G.run.uniques = { seen: { depth: [id, one per difficulty] }, dead: { 'tier:depth': id },
// loot: [drawLegendaries(), one per difficulty] }
export function uniqueOfDepth(L, tier = RUN.tier) {
  if (!UNIQUE_DEPTHS.includes(L) || !G.run) return null;
  const u = (G.run.uniques ??= { seen: {}, dead: {} }), list = (u.seen[L] ??= []);
  if (!list[tier]) list[tier] = drawUnique({ [L]: list.filter(Boolean) }, L, dice);
  return list[tier];
}
// Drawn once per difficulty and kept in the save, the extra one included: dying or reloading never rolls again.
export function uniqueLoot(tier = RUN.tier) {
  const u = (G.run.uniques ??= { seen: {}, dead: {} });
  const d = ((u.loot ??= [])[tier] ??= drawLegendaries(dice));
  if (typeof d.last === 'boolean') d.last = d.last ? dice() * 0.33 : 0.33 + dice() * 0.67; // saves from before ADR 0115 held the outcome of a flat 33 %
  return d;
}
// Legendaries dropped by elites and bosses, one count per difficulty; in the save, so a death takes back what it lost.
export function countLegendary(tier = RUN.tier) {
  const u = (G.run.uniques ??= { seen: {}, dead: {} }); (u.legs ??= [])[tier] = (u.legs[tier] || 0) + 1;
}
export const legendariesFound = (tier = RUN.tier) => G.run?.uniques?.legs?.[tier] || 0;
// What a depth is built with: the playtest panel's choice, else the draw, else nothing. main.js loadLevel asks this
// before the level is generated, because the boss's chamber is carved with it (branches.js) and nobody else lives there.
// `kept`: the depth comes back as it was built (a save, a visit), so nothing is drawn for it: a boss drawn there would
// count as met without ever standing anywhere.
// A Depth Trial has no run to draw for: its boss comes from the layout's seed, so the same layout always holds the same
// one. `want`: a boss picked in the setup (it counts on its own depth only), 'none', or nothing for the drawn one.
export function trialUnique(want, L) {
  if (want === 'none') return null;
  if (UNIQUES[want]?.depth === L) return want;
  const pool = uniqueDrawOn(L) ? uniquesFor(L) : [];
  return pool.length ? pool[(G.levelSeed >>> 5) % pool.length] : null;
}
export function uniqueToBuild(build, L, kept = false) {
  if (G.trial?.boss) return UNIQUES[G.trial.boss]?.depth === L ? G.trial.boss : null; // the boss test of the Depth Trials (bosstest.js)
  if (G.trial && !G.lab && !kept && !build.uq) return trialUnique(G.trial.uq, L);
  const run = G.run && !G.trial && !G.lab;
  if (run && (uniqueDepths().length || UNIQUES[build.uq])) uniqueLoot(); // from depth 1 on, so every checkpoint already holds it
  return build.uq ? (UNIQUES[build.uq] ? build.uq : null) : run && !kept && uniqueDrawOn(L) ? uniqueOfDepth(L) : null;
}
const deadKey = (L = G.level) => `${RUN.tier}:${L}`;
// after the depth's own foes: puts the boss into its chamber, unless this run has slain it here already
export function placeBuiltUnique() {
  const id = G.levelBuild?.uq; if (!UNIQUES[id] || G.run.uniques?.dead?.[deadKey()] === id) return null;
  const e = placeInLair(id); if (!e) return null;
  e.home4run = true;
  setTimeout(() => { if (!e.dead && G.enemies.includes(e)) toast(`Something old waits in ${G.biome.title || "the dark"}`, 'boss'); }, 5200);
  return e;
}
// a resumed run is restored after its depth was built (save.js restoreRun): the one it had slain here goes again
export function dropSlainUnique() { const id = G.run?.uniques?.dead?.[deadKey()]; if (id && G.enemies.some((e) => e.home4run && e.unique === id && !e.dead)) removeUnique(); }
export const lairOf = (map) => map.rooms.find((r) => r.lair) || null;
export function placeInLair(id) {
  const room = lairOf(G.map); if (!room) return null;
  const at = nearFree(room.cx - 0.5, room.cy - 0.5); return makeUnique(id, at.x, at.z, room);
}
function nearFree(x, z) {
  for (let r = 0; r < 6; r += 0.5) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, nx = x + Math.sin(a) * r, nz = z + Math.cos(a) * r; if (freeAt(nx, nz, 0.42)) return { x: nx, z: nz }; }
  return { x, z };
}

// ---------------------------------------------------------------- making one
const PI2 = Math.PI * 2;
const ang = (x, z) => Math.atan2(x, z);
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }; // no loop: ends for any number (ADR 0100)
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const EMBER = 0xff6a2a;

export function makeUnique(id, x, z, room = null, L = G.level) {
  const U = UNIQUES[id]; if (!U) return null;
  const rig = hasRig(rigOf(id)), model = rig ? makeRiggedModel(rigOf(id)) : standIn(U);
  const w = room ? room.w : 16, h = room ? room.h : 14;
  const [[th, td], [sh, sd]] = [UNIQUE.tiers[RUN.tier]?.[U.depth] || [1, 1], UNIQUE.single[RUN.tier]?.[id] || [1, 1]];
  const e = {
    type: 'unique', unique: id, name: U.name, pos: new THREE.Vector3(x, 0, z), r: U.r,
    def: { kind: 'unique', hp: U.hp, speed: U.speed, dmg: U.dmg, range: 3, windup: 0.8, cd: 2, r: U.r, resPhys: 0, myth: 1, xp: 90 },
    hp: Math.round(U.hp * th * sh * enemyHpMul(L) * RUN.diff.hp), dmg: U.dmg * td * sd * enemyDmgMul(L) * RUN.diff.dmg, speed: U.speed * RUN.diff.speed,
    room: room ? room.id : -1, active: false, state: 'chase', t: 0, cd: 0, face: rand(0, PI2), model, scale: 1, flash: 0, kbx: 0, kbz: 0,
    dead: false, deathT: 0, bob: 0, strafe: 1, bar: null, telegraph: null, home: { x, z }, leash: 0, wanderT: 0, senseT: 0, alertT: 0, slot: 0, lift: 0,
    lair: { cx: room ? room.x + w / 2 - 0.5 : x, cz: room ? room.y + h / 2 - 0.5 : z, w, h }, barColor: EMBER,
  };
  e.maxHp = e.hp;
  e.ring = emberRing(U.r * 1.7); model.group.add(e.ring);
  model.group.position.copy(e.pos);
  G.levelGroup.add(model.group); G.enemies.push(e);
  e.S = fresh(e);
  BOSSES[id].setup?.(e, e.S);
  if (!rig) wearRig(e);
  return e;
}
// The models are fetched when a boss is about to appear; a plain figure stands in until its own has arrived.
export const fetchUniqueRig = (id) => { fetchBossProps(id); return UNIQUES[id] ? loadRig(rigOf(id)) : null; };
function wearRig(e) {
  fetchUniqueRig(e.unique).then(() => {
    if (e.dead || e.gone || !hasRig(rigOf(e.unique)) || !G.enemies.includes(e)) return;
    const old = e.model, m = makeRiggedModel(rigOf(e.unique)); old.group.remove(old.body);
    for (const o of [...old.group.children]) m.group.add(o);
    m.group.position.copy(old.group.position); m.group.rotation.copy(old.group.rotation); m.group.visible = old.group.visible;
    old.group.parent?.add(m.group); old.group.removeFromParent(); e.model = m; e.S.ghostly = undefined;
  });
}
const fresh = () => ({ phase: 1, t: 0, wait: 0, co: null, awayT: 0, minions: [], props: [], meter: null, hint: '' });
export const activeUnique = () => G.enemies?.find((e) => e.unique && !e.dead && e.active) || null;
export const livingUnique = () => G.enemies?.find((e) => e.unique && !e.dead) || null;

function engage(e) {
  const U = UNIQUES[e.unique];
  e.active = true; e.S.co = null; e.S.wait = 1.1; e.S.prevTrack = currentTrack();
  if (!e.met) {
    e.met = true; showBanner(U.name, U.quote ? `“${U.quote}”` : U.epithet); shake?.(0.4);
    if (CL.on) logEvent({ k: 'event', id: foeId(e), what: `${U.name} awakes` });
  }
  sfx('bossRoar'); setTrack('boss');
  flashRing(e.pos.x, e.pos.z, 4, EMBER, 0.6);
}
// gives up: back home, healing. What the hero had won so far (hearts, halves, her phase) stays won, as the life does;
// only at full life does the fight start over
function disengage(e) {
  e.active = false; e.S.awayT = 0; e.invuln = false; e.ghost = false; e.lift = 0; e.state = 'chase'; e.takeMul = 1;
  if (e.telegraph) { e.telegraph.dead = true; e.telegraph = null; }
  if (e.S.prevTrack) setTrack(e.S.prevTrack);
  toast(`${e.name} lets you go`, 'warn');
  endFight(e);
  const old = e.S; e.S = fresh(); e.S.carried = true; BOSSES[e.unique].setup?.(e, e.S, old);
}
// The hero leaves the depth for the town (main.js enterTown): a boss he has hurt or woken is whole again when he comes
// back, and the fight starts from the beginning (Chris, 2026-12-23). Stairs and a reload build the depth anew, so it
// stands there fresh anyway; within the depth, leaving its lair only lets it heal slowly.
export function restUniques() {
  for (const e of G.enemies) {
    if (!e.unique || e.dead || (!e.active && !e.S.carried && e.hp >= e.maxHp)) continue;
    e.active = false; e.invuln = false; e.ghost = false; e.lift = 0; e.state = 'chase'; e.takeMul = 1; e.snareT = 0;
    if (e.telegraph) { e.telegraph.dead = true; e.telegraph = null; }
    endFight(e);
    e.hp = e.maxHp; e.S = fresh(); BOSSES[e.unique].setup?.(e, e.S);
    e.pos.x = e.home.x; e.pos.z = e.home.z; e.model.group.position.copy(e.pos);
    toast(`${e.name} recovers fully while you are away`, 'warn');
  }
}
// everything the fight brought goes; the hero gets back what it took
function endFight(e) {
  const S = e.S;
  BOSSES[e.unique].cleanup?.(e, S);
  for (const q of S.props) if (!q.dead) vanish(q);
  for (const m of S.minions) if (!m.dead) vanish(m);
  for (const o of S.meshes || []) dispose(o);
  clearHazards(); releaseHero(); drawBar(null);
}
function vanish(q) { q.dead = true; q.deathT = 0.05; q.onDeath = null; spawnParticles(q.pos.x, 0.6, q.pos.z, 10, [0x8a7a70, 0xffffff], { tex: 'smoke', speed: 1.5, up: 1.2, life: 0.5, size: 0.3 }); }
export function releaseHero() {
  const p = G.player; if (!p) return;
  p.slowK = p.slowM = 1; p.sleepT = 0;
  if (G.darkGems?.size) { G.darkGems.clear(); if (p.stats) computeStats(); }
  if (G._uniqueDark) { G._bossDark = 0; G._uniqueDark = false; }
}
// a level goes (main.js disposeLevel): nothing of a fight may reach the next one
export function clearUniques() { HZ.length = 0; releaseHero(); drawBar(null); }
export function removeUnique() {
  let n = 0;
  for (const e of G.enemies) if (e.unique && !e.dead) { if (e.active && e.S.prevTrack) setTrack(e.S.prevTrack); endFight(e); if (e.telegraph) e.telegraph.dead = true; dispose(e.model.group); e.gone = true; n++; }
  G.enemies = G.enemies.filter((e) => !e.gone);
  return n;
}

// ---------------------------------------------------------------- one frame (entities.js updateEnemies)
export function stepUnique(e, dt) {
  const p = G.player, S = e.S, B = BOSSES[e.unique];
  e.flash -= dt; e.bob += dt; squashEnemy(e, dt); e.kbx = e.kbz = 0;
  if (e.alertT > 0) e.alertT -= dt;
  if (!e.active) idle(e, dt, p);
  else if (!p.dead) {
    if (!S.on) { S.on = true; engage(e); }
    S.t += dt;
    if (S.px !== undefined) { S.vx += ((p.pos.x - S.px) / Math.max(dt, 1e-3) - S.vx) * Math.min(1, dt * 6); S.vz += ((p.pos.z - S.pz) / Math.max(dt, 1e-3) - S.vz) * Math.min(1, dt * 6); } else S.vx = S.vz = 0;
    S.px = p.pos.x; S.pz = p.pos.z;
    const out = Math.abs(p.pos.x - e.lair.cx) > e.lair.w / 2 + 2 || Math.abs(p.pos.z - e.lair.cz) > e.lair.h / 2 + 2;
    S.awayT = out && !G.lab ? S.awayT + dt : 0;
    if (S.awayT > UNIQUE.leaveFor) { disengage(e); return place(e, dt); }
    const held = e.snareT > 0;
    if (held) { e.snareT -= dt; if (e.state === 'windup') { interruptAttack(e); S.wait = Math.min(S.wait, 0.4); } }
    e.takeMul = 1;
    B.tick?.(e, S, dt, p);
    if (e.dead) return;
    if (S.phase === 1 && !B.ownPhase && e.hp <= e.maxHp * UNIQUE.phase2) toPhase2(e, S);
    if (!held) run(e, S, dt);
    S.minions = S.minions.filter((m) => !m.dead); S.props = S.props.filter((q) => !q.dead);
    bar(e, S);
  }
  place(e, dt);
}
function toPhase2(e, S) {
  S.phase = 2; if (e.telegraph) { e.telegraph.dead = true; e.telegraph = null; }
  e.state = 'chase'; e.invuln = false; e.ghost = false; e.lift = 0; S.co = BOSSES[e.unique].phase2?.(e, S) || null; S.wait = 0;
  sfx('bossRoar'); shake?.(0.5); flashRing(e.pos.x, e.pos.z, 5, EMBER, 0.7);
  spawnParticles(e.pos.x, 1.2, e.pos.z, 36, [EMBER, 0xffd8a0, 0xffffff], { speed: 6, up: 3, life: 0.8, size: 0.1 });
  if (CL.on) logEvent({ k: 'event', id: foeId(e), what: 'Phase 2' });
}
function run(e, S, dt) {
  S.wait -= dt; if (S.wait > 0) return;
  S.co ||= BOSSES[e.unique].script(e, S);
  const r = S.co.next(dt);
  if (r.done) S.co = null;
  S.wait = typeof r.value === 'number' ? r.value : 0;
}
function idle(e, dt, p) {
  const d = dist(p.pos, e.pos), dh = dist(e.pos, e.home);
  if (dh > 0.6) step(e, e.home.x, e.home.z, e.speed, dt);
  if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * UNIQUE.heal * dt);
  if (e.S.carried && e.hp >= e.maxHp) { endFight(e); e.S = fresh(); BOSSES[e.unique].setup?.(e, e.S); }
  if (!p.dead && d < UNIQUE.wake && lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z)) e.active = true;
}
function place(e, dt) {
  const m = e.model, S = e.S;
  m.group.position.set(e.pos.x, (e.lift || 0) + (BOSSES[e.unique].float ? Math.sin(e.bob * 1.8) * 0.12 + 0.12 : 0), e.pos.z);
  m.group.rotation.set(0, e.face + (e.yaw || 0), 0);
  if (e.flip) { m.group.rotation.set(Math.PI, -e.face, 0); m.group.position.y = e.lift + UNIQUES[e.unique].height; }
  m.group.visible = !(e.ghost && e.lift < -1);
  if (m.rig) updateRig(e, dt);
  e.ring.visible = !e.flip; e.ring.position.y = 0.05 - (e.lift || 0); // stays on the floor
  e.ring.userData.disc.material.opacity = 0.14 + Math.sin(e.bob * 3) * 0.05;
  // a bow hits several times a second: flash now and then, or the boss would stay a white silhouette
  if (e.flash > 0) { S.flashAt ??= S.t; if (S.t - S.flashAt > 0.1) e.flash = 0; if (S.t - S.flashAt > 0.6) S.flashAt = undefined; }
  flashStep(e);
  S.look?.(dt);
}
function bar(e, S) {
  const U = UNIQUES[e.unique];
  drawBar({ name: U.name, epithet: U.epithet, bars: S.bars || [{ k: e.hp / e.maxHp, color: 'linear-gradient(90deg,#a02a08,#ff6a2a,#ffc080)' }], meter: S.meter, hint: S.hint });
}
// props: they stand, burn, can be shot (entities.js hands them over too)
export function stepProp(q, dt) {
  q.flash -= dt; squashEnemy(q, dt); q.t += dt;
  const o = q.owner;
  if (!o || o.dead || !G.enemies.includes(o)) { q.dead = true; return; }
  if (q.follow) q.follow(q, dt);
  const g = q.model.group;
  g.position.set(q.pos.x, q.lift || 0, q.pos.z);
  if (g.userData.pulse || q.mesh?.userData.pulse) { const m = q.mesh.userData.pulse; m.userData.s0 ??= m.scale.clone(); m.scale.copy(m.userData.s0).multiplyScalar(1 + Math.sin(q.t * 6) * 0.08); }
  q.mesh?.userData.beat?.(q.t, 1, q.flash > 0 ? 0.9 : 0);
  if (q.mesh?.userData.rock) q.mesh.rotation.z = Math.sin(q.t * 4) * 0.22;
  flashStep(q); barStep(q, q.barY || 1.9);
}
function prop(e, o) {
  const mesh = o.mesh, group = new THREE.Group(); group.add(mesh);
  const hp = Math.max(1, Math.round(e.maxHp * o.hp));
  const q = {
    type: 'prop', prop: true, owner: e, name: o.name, pos: new THREE.Vector3(o.x, 0, o.z), r: o.r || 0.5, scale: o.scale || 1, def: { kind: 'prop', hp, speed: 0, dmg: 0, range: 0, windup: 1, cd: 9, r: 0.5, resPhys: 0, myth: 1, xp: 0 },
    hp, maxHp: hp, dmg: 0, speed: 0, room: -1, active: true, state: 'chase', t: 0, cd: 9, face: 0, model: { group, body: mesh, weapon: null }, mesh, flash: 0, kbx: 0, kbz: 0, dead: false, deathT: 0, bob: 0,
    bar: null, telegraph: null, home: { x: o.x, z: o.z }, alertT: 0, summoned: true, lure: o.lure ?? true, barY: o.barY, follow: o.follow, barColor: 0xffc23a, ghost: true, _trialHp: 1, lift: o.lift || 0,
    onDeath: () => { spawnParticles(q.pos.x, 1, q.pos.z, 22, o.colors || [0xffb040, 0xffffff], { speed: 4.5, up: 3, life: 0.6 }); sfx(o.sound || 'porcelain'); o.onBreak?.(q); },
  };
  group.position.copy(q.pos); G.levelGroup.add(group); G.enemies.push(q); e.S.props.push(q);
  if (CL.on) foeId(q);
  return q;
}
// a small foe that serves the boss: little life, little XP, nothing dropped
function summon(e, type, x, z, o = {}) {
  const S = e.S;
  if (S.minions.length >= (o.cap ?? 6)) return null;
  const at = freeAt(x, z, 0.45) ? { x, z } : nearFree(x, z);
  const m = spawnEnemy(type, at.x, at.z, null, o.skin && SKINS[o.skin] ? o.skin : skinHere(), G.level);
  m.summoned = true; m.xpMul = 0.25; m.active = true; m.alertT = 0.5; m.cd = 0.8; m._trialHp = 1;
  m.hp = m.maxHp = Math.max(1, Math.round(m.maxHp * (o.hp ?? 0.6))); if (o.speed) m.speed *= o.speed;
  if (o.scale) { m.scale *= o.scale; m.model.group.scale.multiplyScalar(o.scale); }
  if (o.name) m.name = o.name;
  m.onDeath = o.onDeath || null; m.mind = o.mind || null; m.master = e;
  S.minions.push(m);
  spawnParticles(at.x, 0.2, at.z, 14, o.colors || [0x5a4a3a, 0x8a7a68], { speed: 2.5, up: 3, life: 0.6, size: 0.12 });
  if (CL.on) foeId(m);
  return m;
}
const skinHere = () => (SKINS[G.biome?.id] ? G.biome.id : 'cellar');

// ---------------------------------------------------------------- hazards
export const HZ = [];
export function clearHazards() { for (const h of HZ) dispose(h.mesh); HZ.length = 0; }
// a shockwave with one gap; run through the gap or roll through the ring
function wave(e, o) {
  const h = { k: 'ring', e, x: o.x ?? e.pos.x, z: o.z ?? e.pos.z, r: o.r0 ?? 0.5, speed: o.speed, max: o.max ?? 20, gapA: o.gapA, gapW: o.gapW, dmg: o.dmg, what: o.what, hit: false, mesh: ringMesh(o.color ?? 0xff8a3a, o.gapA, o.gapW) };
  h.mesh.position.x = h.x; h.mesh.position.z = h.z; h.mesh.scale.set(h.r, 1, h.r); G.levelGroup.add(h.mesh); HZ.push(h); return h;
}
// a pool on the ground. kind: wax (slows, can burn), fire, holy (hurts both sides)
function pool(e, kind, x, z, r, life, o = {}) {
  const c = { wax: [0xe8c884, 0.55, false], fire: [0xff5a10, 0.45, true], holy: [0xfff0b0, 0.4, true], ink: [0x140a1a, 0.7, false], script: [0x6a2206, 0.6, false], lull: [0xff7ac8, 0.34, true] }[kind];
  const h = { k: 'pool', kind, e, x, z, r, life, t: 0, tick: 0, burn: 0, dmg: o.dmg ?? 0.4, mesh: discMesh(c[0], r, c[1], c[2], kind === 'wax' ? 0xfff0c0 : kind === 'script' ? 0xffa020 : c[0]) };
  h.mesh.position.x = x; h.mesh.position.z = z; G.levelGroup.add(h.mesh); HZ.push(h); return h;
}
// a wedge of ground breaks away for a while (the Last Herald): it glows, then it is gone; rolling over it is allowed
function breach(e, x, z, angle, half, r, life) {
  const h = { k: 'gap', shape: 'cone', e, x, z, angle, half, r, r0: 1.4, warm: 1.1, t: 0, life, dmg: UNIQUES.herald.fall, what: 'The fall', mesh: gapMesh(1.4, r, half, 0x05040c, 0xa8c0ff) };
  h.mesh.position.x = x; h.mesh.position.z = z; h.mesh.rotation.y = angle - Math.PI / 2; G.levelGroup.add(h.mesh); HZ.push(h); return h;
}
// the hero is over the drop: hurt, and put back on firm ground at (x, z)
function fall(h, x, z) {
  const p = G.player; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, h.what));
  const at = nearFree(x, z);
  spawnParticles(p.pos.x, 0.4, p.pos.z, 24, [0xffffff, 0xa8b8ff], { tex: 'smoke', speed: 2.5, up: 1, life: 0.7, size: 0.4 });
  p.pos.set(at.x, 0, at.z); p.kbx = p.kbz = 0; p.iframes = Math.max(p.iframes, 1); dmgNum(p.pos, 'You fell', '#a8c0ff', true); sfx('slam');
}
// firm ground: inside the island's edge and not over a breach
const overDrop = (x, z) => HZ.some((h) => (h.k === 'gap' && h.warm <= 0 && telegraphCovers(h, x, z, 0.4) && Math.hypot(x - h.x, z - h.z) > h.r0) || (h.k === 'edge' && h.mode === 'fall' && Math.hypot(x - h.x, z - h.z) > h.R - 0.6));
// a boss's idea, said big the first time it shows in a fight
function idea(e, title, text) { if (e.S.told) return; e.S.told = true; showBanner(title, text); }
function ignite(h, sec) { if (h.burn > 0) return; h.burn = sec; h.tick = 0.35; h.mesh.userData.disc.material.color.setHex(0xff6a10); h.mesh.userData.disc.material.blending = THREE.AdditiveBlending; FX.blast(h.x, 0.3, h.z, [0xff8a20, 0xff4a10], h.r * 0.5); sfx('burst'); }
// the arena's edge: outside R it burns (trench) or drops the hero (island)
function setEdge(e, S, R, o) {
  if (S.edge) { dispose(S.edge.mesh); HZ.splice(HZ.indexOf(S.edge), 1); }
  if (!R) { S.edge = null; return; }
  const h = { k: 'edge', e, R, warm: o.warm ?? 1, tick: 0, dmg: o.dmg, mode: o.mode, what: o.what, x: e.lair.cx, z: e.lair.cz, mesh: edgeMesh(e.lair, R, o.color, o.opacity, o.rim) };
  G.levelGroup.add(h.mesh); HZ.push(h); S.edge = h; return h;
}
export const hazardAt = (h, x, z, pad = 0) => (h.k === 'pool' ? Math.hypot(x - h.x, z - h.z) < h.r + pad : h.k === 'edge' ? Math.hypot(x - h.x, z - h.z) > h.R - pad : h.k === 'gap' ? telegraphCovers(h, x, z, pad) && Math.hypot(x - h.x, z - h.z) > h.r0 : false);
export function updateUniques(dt) {
  const p = G.player;
  if (!p) return;
  p.slowK = 1;
  if (!activeUnique()) { if (HZ.length) clearHazards(); drawBar(null); return; }
  for (let i = HZ.length - 1; i >= 0; i--) {
    const h = HZ[i]; if (!h) continue; // the light just killed the boss, and its hazards went with it
    const d = Math.hypot(p.pos.x - h.x, p.pos.z - h.z);
    if (h.k === 'ring') {
      const before = h.r; h.r += h.speed * dt; h.mesh.scale.set(h.r, 1, h.r);
      if (!h.hit && !p.dead && d > before - 0.35 && d < h.r + 0.25) {
        const inGap = h.gapW > 0 && Math.abs(angDiff(ang(p.pos.x - h.x, p.pos.z - h.z), h.gapA)) < h.gapW / 2;
        if (!inGap) { h.hit = true; damagePlayer(h.dmg, h.x, h.z, foeSrc(h.e, h.what), { ranged: true }); }
      }
      if (h.r > h.max) { dispose(h.mesh); HZ.splice(i, 1); }
    } else if (h.k === 'pool') {
      h.t += dt; h.tick -= dt;
      if (h.burn > 0) { h.burn -= dt; if (Math.random() < dt * 14) spawnParticles(h.x + rand(-h.r, h.r) * 0.7, 0.2, h.z + rand(-h.r, h.r) * 0.7, 1, [0xffa030, 0xff5a10], { tex: 'flame', speed: 0.4, up: 2.2, grav: -1.5, life: 0.5, size: 0.35 }); if (h.burn <= 0) h.life = 0; }
      const inside = !p.dead && d < h.r + p.r * 0.4;
      if (inside && h.kind === 'wax' && !(h.burn > 0)) p.slowK = Math.min(p.slowK ?? 1, UNIQUES.abbot.slow);
      const hot = h.burn > 0 || h.kind === 'fire' || h.kind === 'holy';
      if (hot && inside && h.tick <= 0) { h.tick = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, h.kind === 'holy' ? 'Holy light' : 'Burning ground')); }
      if (h.kind === 'holy' && h.e && !h.e.dead && dist(h.e.pos, h) < h.r + h.e.r) { h.bossT = (h.bossT || 0) - dt; if (h.bossT <= 0) { h.bossT = 0.6; damageEnemy(h.e, h.e.maxHp * UNIQUES.warden.bite * 0.5, 'myth', { noMod: true, noKb: true, quiet: false, silent: true, skill: 'holy-light' }); } }
      if (h.kind === 'script' && h.t > 0.35 && Math.random() < dt * 5) spawnParticles(h.x + rand(-h.r, h.r) * 0.6, 0.15, h.z + rand(-h.r, h.r) * 0.6, 1, [0xffa030, 0xff5a10], { tex: 'flame', speed: 0.3, up: 1.8, grav: -1.5, life: 0.45, size: 0.3 });
      if (h.kind === 'script' && inside && h.t > 0.35 && p.iframes <= 0 && !(h.e.S.inkT > 0)) { h.e.S.inkT = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, 'Burning script')); } // one clock for the whole trail
      const left = h.life - h.t; h.mesh.scale.setScalar(Math.min(1, h.t * 5, Math.max(0.01, left * 2)));
      if (left <= 0) { dispose(h.mesh); HZ.splice(i, 1); }
    } else if (h.k === 'edge') {
      h.warm -= dt; h.tick -= dt;
      h.mesh.userData.fill.material.opacity += ((h.warm > 0 ? 0.25 + Math.sin(G.time * 14) * 0.12 : h.mode === 'fall' ? 0.96 : 0.62) - h.mesh.userData.fill.material.opacity) * Math.min(1, dt * 8);
      if (h.warm > 0 || p.dead || d < h.R + 0.1) continue;
      if (h.mode === 'fall') {
        if (p.dodgeT > 0) continue; // rolling over it is allowed, ending there is not
        const a = ang(p.pos.x - h.x, p.pos.z - h.z); let q = null;
        for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) { const x = h.x + Math.sin(a + o) * (h.R - 1.5), z = h.z + Math.cos(a + o) * (h.R - 1.5); if (!overDrop(x, z)) { q = { x, z }; break; } }
        fall(h, (q || h).x, (q || h).z);
      } else { p.slowK = Math.min(p.slowK ?? 1, 0.75); if (h.tick <= 0) { h.tick = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, h.what)); } }
    } else if (h.k === 'gap') {
      h.warm -= dt; h.t += dt; const f = h.mesh.userData.fill.material, left = h.life - h.t;
      f.opacity += ((h.warm > 0 ? 0.3 + Math.sin(G.time * 16) * 0.14 : left < 0.6 ? 0.3 : 0.96) - f.opacity) * Math.min(1, dt * 9);
      if (left <= 0) { dispose(h.mesh); HZ.splice(i, 1); continue; }
      if (h.warm > 0 || left < 0.6 || p.dead || p.dodgeT > 0 || d < h.r0 || !telegraphCovers(h, p.pos.x, p.pos.z, -0.1)) continue;
      // back beside the break, on the nearer side first
      const dd = Math.min(Math.max(d, 2.5), h.r - 1), side = angDiff(ang(p.pos.x - h.x, p.pos.z - h.z), h.angle) >= 0 ? 1 : -1; let q = null;
      for (const o of [side, -side]) for (const w of [0.7, 1.2, 2]) { const a = h.angle + o * (h.half + w / dd + 0.15), x = h.x + Math.sin(a) * dd, z = h.z + Math.cos(a) * dd; if (!q && !overDrop(x, z)) q = { x, z }; }
      fall(h, (q || h).x, (q || h).z);
    } else if (h.k === 'wire') {
      h.t += dt; h.arm -= dt;
      h.mesh.material.opacity = h.arm > 0 ? 0.08 : 0.42 + Math.sin(h.t * 5) * 0.12;
      if (h.arm <= 0 && !p.dead && p.dodgeT <= 0 && telegraphCovers(h, p.pos.x, p.pos.z, 0.1)) { h.arm = 5; p.rootT = Math.max(p.rootT || 0, h.hold); dmgNum(p.pos, 'Held!', '#9aff7a', true); sfx('crawl'); spawnParticles(p.pos.x, 0.3, p.pos.z, 16, [0x6a4a2a, 0x8aff6a], { speed: 2, up: 2, life: 0.6 }); }
    }
  }
}

// ---------------------------------------------------------------- moves
const hero = () => G.player;
const aimAt = (e, lead = 0) => { const p = hero(); return ang(p.pos.x - e.pos.x + (e.S.vx || 0) * lead, p.pos.z - e.pos.z + (e.S.vz || 0) * lead); };
const inLair = (e, x, z, m = 1) => ({ x: clamp(x, e.lair.cx - e.lair.w / 2 + m, e.lair.cx + e.lair.w / 2 - m), z: clamp(z, e.lair.cz - e.lair.h / 2 + m, e.lair.cz + e.lair.h / 2 - m) });
const half = (e) => Math.min(e.lair.w, e.lair.h) / 2;
function spot(e, r0, r1, from = { x: e.lair.cx, z: e.lair.cz }) {
  for (let t = 0; t < 24; t++) { const a = rand(0, PI2), r = rand(r0, r1), c = inLair(e, from.x + Math.sin(a) * r, from.z + Math.cos(a) * r, 1.4); if (freeAt(c.x, c.z, 0.5)) return c; }
  return nearFree(e.lair.cx, e.lair.cz);
}
// n places around the middle, evenly spread
const around = (e, n, r, off = 0) => Array.from({ length: n }, (_, i) => { const a = off + i / n * PI2, c = inLair(e, e.lair.cx + Math.sin(a) * r, e.lair.cz + Math.cos(a) * r, 1.4); return nearFree(c.x, c.z); });
const turn = (e, a, dt, k = 6) => { e.face += angDiff(a, e.face) * Math.min(1, dt * k); };
function step(e, tx, tz, speed, dt, face = true) {
  let dx = tx - e.pos.x, dz = tz - e.pos.z, l = Math.hypot(dx, dz);
  if (l < 0.05) return true;
  if (face) turn(e, ang(dx, dz), dt);
  if (!lineClear(e.pos.x, e.pos.z, tx, tz)) { const f = tx === hero().pos.x ? flowStep(e.pos.x, e.pos.z) : null; if (f) { dx = f[0] - e.pos.x; dz = f[1] - e.pos.z; l = Math.hypot(dx, dz) || 1; } }
  const s = Math.min(l, speed * dt), ox = e.pos.x, oz = e.pos.z; moveCircle(e, dx / l * s, dz / l * s);
  if (Math.hypot(e.pos.x - ox, e.pos.z - oz) < s * 0.3) moveCircle(e, -dz / l * s, dx / l * s); // slide past a pillar
  return l < 0.3;
}
function* approach(e, d, maxT, mul = 1) {
  for (let t = maxT; t > 0;) { const dt = yield; t -= dt; const p = hero(); if (dist(p.pos, e.pos) <= d && lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z)) return true; step(e, p.pos.x, p.pos.z, e.speed * mul, dt); }
  return false;
}
// hovers at a distance and drifts sideways
function* hover(e, d, sec, mul = 1) {
  for (let t = sec; t > 0;) {
    const dt = yield; t -= dt; const p = hero(), a = aimAt(e), now = dist(p.pos, e.pos), out = clamp((now - d) / 2, -1, 1), s = e.strafe * 0.7;
    const c = inLair(e, e.pos.x + Math.sin(a) * out + Math.cos(a) * s, e.pos.z + Math.cos(a) * out - Math.sin(a) * s, 1.2);
    const ox = e.pos.x, oz = e.pos.z; step(e, c.x, c.z, e.speed * mul * Math.min(1, Math.abs(out) + 0.6), dt, false); turn(e, a, dt);
    if (Math.hypot(e.pos.x - ox, e.pos.z - oz) < e.speed * dt * 0.2) e.strafe *= -1;
  }
}
function hurt(e, mul, what, x = e.pos.x, z = e.pos.z, o = {}) { const p = hero(), hit = p.iframes <= 0 && damagePlayer(e.dmg * mul * (e.S.dealt || 1), x, z, foeSrc(e, what), o); return hit; }
// one red warning and what it does. o: shape, tell, r / len / width / half, angle, x, z, dmg, what, fx(t, hit), onHit, free (no wind-up)
function mark(e, o) {
  const p = hero();
  return addTelegraph({
    shape: o.shape || 'circle', x: o.x ?? e.pos.x, z: o.z ?? e.pos.z, r: o.r, len: o.len, width: o.width, half: o.half, angle: o.angle, dur: o.tell, color: o.color,
    onFire: (t) => {
      if (e.dead || !e.active) return;
      const hit = telegraphCovers(t, p.pos.x, p.pos.z, p.r * 0.5);
      o.fx?.(t, hit);
      if (hit && o.dmg) { if (hurt(e, o.dmg, o.what, o.x ?? e.pos.x, o.z ?? e.pos.z, { ranged: !!o.ranged })) o.onHit?.(); }
    },
  });
}
function* strike(e, o) {
  const a = o.angle ?? aimAt(e); e.face = a;
  const t = mark(e, { ...o, angle: a, tell: o.tell / (o.haste || 1) });
  e.telegraph = t; e.state = 'windup'; e.windupLen = t.dur; e.t = t.dur;
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: o.what });
  yield t.dur + 0.02;
  if (e.telegraph === t) e.telegraph = null;
  e.state = 'recover'; yield 0.3; e.state = 'chase';
  return !t.dead;
}
// wind up without a mark on the ground (casts, tolls)
function* cast(e, sec, what) { e.state = 'windup'; e.windupLen = sec; e.t = sec; if (what && CL.on) logEvent({ k: 'attack', id: foeId(e), what }); yield sec; e.state = 'recover'; }
const calm = function* (e, sec) { yield Math.min(0.3, sec); e.state = 'chase'; if (sec > 0.3) yield sec - 0.3; };
function shot(e, x, z, a, o) { return spawnProj({ kind: 'bolt', owner: 'e', x: x + Math.sin(a) * 0.5, z: z + Math.cos(a) * 0.5, a, speed: o.speed ?? 8, dmg: Math.round(e.dmg * o.dmg * (e.S.dealt || 1)), life: o.life ?? 2.5, r: o.r ?? 0.24, color: o.color, core: o.core, homing: o.homing, by: foeSrc(e, o.what), onHero: o.onHero }); }
function fan(e, n, spread, o) { const a = o.angle ?? aimAt(e); for (let i = 0; i < n; i++) shot(e, e.pos.x, e.pos.z, a + (i - (n - 1) / 2) * spread, o); sfx('bossShot'); }
const slamFx = (c, big = 1) => (t) => { flashRing(t.x, t.z, t.r || 2, c, 0.35); spawnParticles(t.x, 0.3, t.z, 20 * big, [c, 0x8a7a68], { speed: 5, up: 3, life: 0.5, size: 0.12 }); FX.dust(t.x, t.z, 8); sfx('slam'); shake?.(0.25 * big); };
const sweepFx = (e, c) => (t) => { slashArc(t.x, t.z, t.angle, t.r, t.half * 2, c); sfx('swing3'); };
const beamFx = (c) => (t) => { for (let i = 1; i < t.len; i += 0.7) spawnParticles(t.x + Math.sin(t.angle) * i, 0.5, t.z + Math.cos(t.angle) * i, 3, [c, 0xffffff], { speed: 1.6, up: 2.2, life: 0.4, size: 0.14 }); sfx('spell'); };
const meshes = (e, o, x, z) => { o.position.x = x; o.position.z = z; G.levelGroup.add(o); (e.S.meshes ??= []).push(o); return o; };
const unmesh = (e, o) => { dispose(o); e.S.meshes = (e.S.meshes || []).filter((m) => m !== o); };
const say = (e, text, color = '#ffb07a') => dmgNum(e.pos, text, color, true);

// ================================================================ the twelve
const BOSSES = {
  // ---------------------------------------------------------------- depth 2
  sexton: {
    setup(e, S) { S.graves = around(e, 6, half(e) * 0.72, 0.4).map((g) => ({ ...g, used: false, mesh: meshes(e, PROPS.grave(), g.x, g.z) })); S.blind = 0; },
    tick(e, S, dt, p) {
      const U = UNIQUES.sexton;
      S.dealt = S.blind > 0 ? U.blindDealt : 1;
      if (S.blind > 0) {
        S.blind -= dt; e.takeMul = U.blindTaken; S.hint = S.edge ? 'Blind: hit him now, but stay inside the ring, the trench burns!' : 'Blind: he cannot dig, but he swings wildly. Hit him now!';
        S.meter = { k: S.blind / U.blindFor, label: 'Blind', color: '#ffc23a' };
      } else {
        S.meter = null; S.hint = S.edge ? 'Stay inside the ring, the trench burns. Shoot his lantern to blind him' : 'Shoot his lantern: without it he cannot dig after you';
        if (!S.lamp || S.lamp.dead) S.lamp = prop(e, { name: 'His lantern', mesh: PROPS.lantern(), x: e.pos.x, z: e.pos.z, r: 0.38, hp: U.lanternHp, barY: 1.7, onBreak: () => { S.blind = U.blindFor; S.lamp = null; say(e, 'Blind!'); if (e.telegraph) e.telegraph.dead = true; e.invuln = e.ghost = false; e.lift = 0; S.co = null; S.wait = 0.8; e.state = 'chase'; },
          follow: (q) => { const a = e.face + 1.25; q.pos.set(e.pos.x + Math.sin(a) * 1.15, 0, e.pos.z + Math.cos(a) * 1.15); q.invuln = !!e.ghost; q.model.group.visible = !e.ghost; } });
      }
      if (S.edge) return;
    },
    *phase2(e, S) {
      say(e, 'He digs you in'); yield* cast(e, 1.1); setEdge(e, S, Math.min(UNIQUES.sexton.ring, half(e) - 0.6), { mode: 'burn', dmg: 0.45, what: 'The open trench', color: 0x1a0d06, opacity: 0.2, rim: 0xff6a2a, warm: 1.4 });
      slamFx(0xff6a2a)({ x: e.pos.x, z: e.pos.z, r: 3 }); yield* calm(e, 0.5);
    },
    *script(e, S) {
      const U = UNIQUES.sexton, fast = S.phase === 2 ? 1.15 : 1;
      if (S.blind > 0) {
        yield* approach(e, 3.4, 1.4, 1.35);
        yield* strike(e, { shape: 'cone', tell: 0.6, r: 4, half: 1.4, angle: aimAt(e) + rand(-0.7, 0.7), dmg: 1.2, what: 'Blind sweep', fx: sweepFx(e, 0xffc080) });
        yield 0.25; return; // the reward for shooting the lantern: time to hit him
      }
      const d = dist(hero().pos, e.pos);
      if (d < 3.6) { yield* strike(e, { shape: 'cone', tell: 0.62, haste: fast, r: 3.7, half: 1.05, dmg: 1.2, what: 'Shovel sweep', fx: sweepFx(e, 0xffc080) }); yield 0.35; }
      else {
        yield* cast(e, 0.5, 'Shovelful of earth'); fan(e, 5, 0.17, { dmg: 0.6, speed: 8.5, color: 0x8a6a3a, core: 0xc0a070, r: 0.27, what: 'Shovelful of earth' }); yield* calm(e, 0.6);
        yield* approach(e, 3, 0.9);
      }
      // under the ground after the hero, up under his feet
      const dives = S.phase === 2 ? 2 : 1;
      e.ghost = e.invuln = true;
      const m = meshes(e, PROPS.mound(), e.pos.x, e.pos.z);
      sfx('crawl'); FX.dust(e.pos.x, e.pos.z, 14);
      for (let t = 0.35; t > 0;) { const dt = yield; t -= dt; e.lift -= 7 * dt; }
      for (let i = 0; i < dives; i++) {
        for (let t = rand(1.1, 1.8); t > 0;) {
          const dt = yield; t -= dt; const p = hero(); if (dist(p.pos, e.pos) > 0.6) step(e, p.pos.x, p.pos.z, 6.2, dt);
          m.position.set(e.pos.x, 0, e.pos.z); if (Math.random() < dt * 20) spawnParticles(e.pos.x, 0.1, e.pos.z, 2, [0x6a5238, 0x4a3a2a], { speed: 2, up: 2.4, life: 0.5, size: 0.14 });
          for (const g of S.graves) if (!g.used && dist(g, e.pos) < 2.1) { g.used = true; unmesh(e, g.mesh); for (let k = 0; k < U.dead; k++) summon(e, 'swarmer', g.x + rand(-0.6, 0.6), g.z + rand(-0.6, 0.6), { cap: U.cap, name: 'Buried Dead' }); toast('The grave opens', 'warn'); }
        }
        const p = hero(); e.pos.x = p.pos.x; e.pos.z = p.pos.z; m.position.set(e.pos.x, 0, e.pos.z);
        const tell = U.tell / fast; mark(e, { tell, r: 2.4, dmg: U.burst, what: 'Out of the ground', fx: slamFx(0xb08050) });
        if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: 'Out of the ground' });
        yield tell;
      }
      unmesh(e, m); e.lift = 0; e.ghost = e.invuln = false;
      if (S.graves.every((g) => g.used)) S.graves = around(e, 4, half(e) * 0.6, rand(0, 3)).map((g) => ({ ...g, used: false, mesh: meshes(e, PROPS.grave(), g.x, g.z) }));
      yield 1.1; // out of breath: the window
    },
  },

  rootwife: {
    ownPhase: true,
    setup(e, S, old) {
      S.phase = old?.phase || 1; S.burst = old?.burst || [false, false, false];
      const up = S.phase === 1; e.lift = up ? 2.4 : 0; e.flip = up; e.invuln = e.ghost = up;
      const at = old?.spots || around(e, 3, half(e) * 0.66, rand(0, 2)); S.spots = at;
      for (let i = 0; i < 3; i++) {
        const a = at[i], b = at[(i + 1) % 3], len = Math.hypot(b.x - a.x, b.z - a.z), m = lineMesh(len, 0.16, 0x9aff7a, 0.4);
        const h = { k: 'wire', e, shape: 'line', x: a.x, z: a.z, angle: ang(b.x - a.x, b.z - a.z), len, width: 0.3, t: 0, arm: 1, hold: UNIQUES.rootwife.wireHold, mesh: m };
        m.rotation.y = h.angle; m.position.x = (a.x + b.x) / 2; m.position.z = (a.z + b.z) / 2; S.wires = [...(S.wires || []), h];
      }
      S.idleHang = true;
      S.asleep = at.map((s, i) => meshes(e, PROPS.heart(S.burst[i]), s.x, s.z)); // dark until she wakes; burst ones stay husks
    },
    tick(e, S, dt) {
      const U = UNIQUES.rootwife;
      if (!S.armed) {
        S.armed = true;
        S.asleep.forEach((m, i) => { if (!S.burst[i]) unmesh(e, m); });
        for (const h of S.wires) { G.levelGroup.add(h.mesh); HZ.push(h); }
        S.hearts = S.spots.map((s, i) => !S.burst[i] && prop(e, { name: `Sap-heart ${i + 1}`, mesh: PROPS.heart(), x: s.x, z: s.z, r: 0.6, hp: U.heartHp, barY: 2.1, colors: [0xff8a1a, 0xffc060], onBreak: () => {
          S.burst[i] = true; meshes(e, PROPS.heart(true), s.x, s.z); // an open, cold husk stays
          const left = S.props.filter((q) => !q.dead && q.name.startsWith('Sap')).length;
          e.hp = Math.max(1, e.hp - e.maxHp * 0.12); e.flash = 0.2; sfx('scream'); shake?.(0.3); say(e, left ? `${left} hearts left` : 'She falls!'); S.sink = left * 0.8;
          if (!left) { toPhase2(e, S); e.lift = 1.2; e.invuln = e.ghost = true; }
        } })).filter(Boolean);
        S.sink = S.hearts.length * 0.8;
      }
      if (S.phase === 1) { e.lift += (S.sink - e.lift) * Math.min(1, dt * 3); S.hint = 'She cannot be hurt up there: burst the three glowing sap-hearts. Green roots hold you'; }
      else S.hint = 'She crawls after you. Keep moving, her roots follow';
      const hot = S.props.filter((q) => !q.dead && q.name.startsWith('Sap'));
      S.meter = S.phase === 1 ? { k: hot.length / 3, label: `${hot.length} sap-hearts`, color: '#ff9a2a' } : null;
    },
    *phase2(e, S) {
      for (let t = 0.5; t > 0;) { const dt = yield; t -= dt; e.lift = Math.max(0, e.lift - 5 * dt); }
      e.lift = 0; e.flip = false; e.invuln = e.ghost = false; slamFx(0x9a7a4a, 1.5)({ x: e.pos.x, z: e.pos.z, r: 3.5 });
      yield 2.2; // stunned by the fall
    },
    *script(e, S) {
      const U = UNIQUES.rootwife;
      const lash = (tell) => strike(e, { shape: 'line', tell, len: 13, width: 1.5, dmg: U.lash, what: 'Root lash', ranged: true, fx: beamFx(0x8a6a3a), onHit: () => { const p = hero(), a = ang(e.pos.x - p.pos.x, e.pos.z - p.pos.z), k = Math.min(20, dist(e.pos, p.pos) * 3.4); p.kbx = Math.sin(a) * k; p.kbz = Math.cos(a) * k; p.rootT = Math.max(p.rootT || 0, U.hold); } });
      if (S.phase === 1) {
        yield* lash(0.85); yield 0.5;
        yield* cast(e, 0.6, 'Thorn rain');
        for (let i = 0; i < 3; i++) { const p = hero(); mark(e, { x: p.pos.x + (S.vx || 0) * 0.3, z: p.pos.z + (S.vz || 0) * 0.3, r: 1.7, tell: 0.85, dmg: 0.9, what: 'Root spike', fx: slamFx(0x7a5a34, 0.6) }); yield 0.45; }
        yield* calm(e, 0.6);
        if (S.minions.length < U.cap - 1) { for (let i = 0; i < U.pods; i++) pod(e, S, U); yield 0.8; }
        return;
      }
      const near = yield* approach(e, 2.6, 2.2, 1.15);
      if (near) { yield* strike(e, { shape: 'cone', tell: 0.5, r: 3.4, half: 0.95, dmg: 1.1, what: 'Claws', fx: sweepFx(e, 0xc0a070) }); yield* strike(e, { shape: 'cone', tell: 0.38, r: 3.6, half: 0.95, dmg: 1.1, what: 'Claws', fx: sweepFx(e, 0xc0a070) }); yield 0.7; }
      else { yield* lash(0.7); yield 0.3; }
      for (let i = 0; i < 4; i++) { const p = hero(); mark(e, { x: p.pos.x, z: p.pos.z, r: 1.6, tell: 0.7, dmg: 0.9, what: 'Root spike', fx: slamFx(0x7a5a34, 0.6) }); yield 0.38; }
      if (S.minions.length < 3) pod(e, S, U);
      yield 0.9;
    },
  },

  moth: {
    float: true,
    setup(e, S) { S.candles = around(e, UNIQUES.moth.candles, half(e) * 0.68, 0.3).map((c, i) => ({ ...c, lit: i % 2 === 0, mesh: meshes(e, PROPS.candle(i % 2 === 0), c.x, c.z) })); S.dust = 0; S.sinceSnuff = 0; },
    tick(e, S, dt, p) {
      const U = UNIQUES.moth;
      for (const c of S.candles) {
        if (!c.lit && dist(c, p.pos) < 1.5) { c.lit = true; sfx('dustChime'); FX.rise?.(c.x, c.z, [0xffd060, 0xffffff], 14, 0.5); }
        c.mesh.userData.flame.visible = c.lit; if (c.lit) c.mesh.userData.flame.scale.y = 1 + Math.sin(S.t * 13 + c.x) * 0.06;
      }
      const lit = S.candles.filter((c) => c.lit), inLight = lit.some((c) => dist(c, e.pos) < U.light);
      S.inLight = inLight; if (!e.invuln) e.takeMul = inLight ? 1 : U.darkTaken;
      if (!lit.length && !e.invuln) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * U.darkHeal * dt);
      S.dust = Math.max(0, S.dust - dt * 0.25);
      p.slowM = S.dust > 0 ? 0.75 : 1;
      G._uniqueDark = true; G._bossDark = clamp(0.72 - lit.length * 0.12 + S.dust * 0.3, 0, 0.9);
      if (S.ghostly !== !inLight) { S.ghostly = !inLight; e.model.group.traverse((o) => { if (o.isMesh && o.material && !o.userData.own && o.material.side !== THREE.BackSide && o.parent !== e.ring) { if (!o.userData.m0) { o.userData.m0 = o.material; o.userData.m1 = o.material.clone(); o.userData.m1.transparent = true; o.userData.m1.opacity = 0.35; } o.material = S.ghostly ? o.userData.m1 : o.userData.m0; if (o.userData.mat) o.userData.mat = o.material; } }); }
      S.hint = lit.length ? (inLight ? 'She stands in the light: hit her now!' : 'In the dark your hits barely touch her. Lure her to a burning candle') : 'All dark: she heals. Walk past a candle to light it again';
      S.meter = { k: lit.length / S.candles.length, label: `${lit.length} of ${S.candles.length} candles`, color: '#ffc23a' };
    },
    cleanup(e) { e.model.group.traverse((o) => { if (o.userData?.m0) { o.material = o.userData.m0; o.userData.mat = null; } }); },
    *phase2(e, S) { yield* swarm(e, S); },
    *script(e, S) {
      const U = UNIQUES.moth, p = hero(), lit = S.candles.filter((c) => c.lit);
      yield* hover(e, 5, 0.8);
      // the dives: the first at the light nearest to the hero or at the hero, the rest quickly after each other where the
      // hero is running to
      const near = lit.filter((c) => dist(c, p.pos) < 5).sort((a, b) => dist(a, p.pos) - dist(b, p.pos))[0], n = U.dives[S.phase - 1];
      for (let i = 0; i < n; i++) {
        const a = !i && near && Math.random() < 0.5 ? ang(near.x - e.pos.x, near.z - e.pos.z) : aimAt(e, i ? U.lead : 0.2), len = Math.min(13, dist(p.pos, e.pos) + 4);
        const x0 = e.pos.x, z0 = e.pos.z;
        const ok = yield* strike(e, { shape: 'line', tell: i ? 0.7 : 0.75, len, width: 1.9, angle: a, dmg: U.dive, what: 'Dive', fx: beamFx(0xe8d8b0) });
        if (ok) for (let t = 0.28; t > 0;) { const dt = yield; t -= dt; moveCircle(e, Math.sin(a) * (len / 0.28) * dt, Math.cos(a) * (len / 0.28) * dt); if (Math.hypot(e.pos.x - x0, e.pos.z - z0) > len) break; }
        if (!ok) break;
      }
      yield 0.7;
      yield* strike(e, { shape: 'cone', tell: 0.7, r: 8, half: 0.6, dmg: U.dust, what: 'Wing dust', color: 0xc8b48a, ranged: true, onHit: () => { S.dust = 1; }, fx: (t) => { for (let i = 0; i < 26; i++) { const b = t.angle + rand(-t.half, t.half), r = rand(1, t.r); spawnParticles(t.x + Math.sin(b) * r, 1, t.z + Math.cos(b) * r, 1, [0xe8dcc0, 0xb8a888], { tex: 'smoke', speed: 0.6, up: 0.4, life: 1, size: 0.5 }); } sfx('ghostGlide'); } });
      fan(e, U.moths[S.phase - 1], 0.3, { dmg: 0.6, speed: 4.6, homing: 1.2, life: 3, color: 0xe8d8a0, what: 'Moths' });
      yield 0.6;
      S.sinceSnuff++; // in rounds: she goes for a light every second time
      const burning = S.candles.filter((c) => c.lit);
      if (S.sinceSnuff >= U.snuff && burning.length) {
        S.sinceSnuff = 0; const c = burning.sort((m, n) => dist(m, e.pos) - dist(n, e.pos))[0];
        for (let t = 3; t > 0 && dist(c, e.pos) > 1.2;) { const dt = yield; t -= dt; step(e, c.x, c.z, e.speed * 1.4, dt); }
        yield* cast(e, 1.1, 'Snuff'); if (dist(c, e.pos) < 2.2) { c.lit = false; spawnParticles(c.x, 1.5, c.z, 12, 0x8a8088, { tex: 'smoke', speed: 0.8, up: 1.6, life: 1, size: 0.35 }); sfx('ghostFlicker'); }
        yield* calm(e, 0.6);
      }
      if (S.phase === 2 && Math.random() < 0.4) yield* swarm(e, S);
    },
  },

  // ---------------------------------------------------------------- depth 4
  bell: {
    setup(e, S) { S.heat = 0; const q = inLair(e, e.lair.cx + e.lair.w * 0.32, e.lair.cz - e.lair.h * 0.28, 2); S.pool = nearFree(q.x, q.z); meshes(e, PROPS.quench(), S.pool.x, S.pool.z); },
    tick(e, S, dt) {
      const U = UNIQUES.bell;
      if (!S.cooling) S.heat = Math.min(1, S.heat + dt / U.heatFor * (S.phase === 2 ? 1.25 : 1));
      else e.takeMul = U.coolTaken;
      if (Math.random() < dt * S.heat * 16) spawnParticles(e.pos.x + rand(-0.6, 0.6), rand(0.8, 2.2), e.pos.z + rand(-0.6, 0.6), 1, [0xff6a1a, 0xffc040], { tex: 'ember', speed: 0.6, up: 2, grav: -1, life: 0.8, size: 0.09 });
      S.meter = { k: S.heat, label: S.cooling ? 'Quenching' : 'Heat', color: 'linear-gradient(90deg,#7a2a10,#ff5a10,#ffd060)' };
      S.hint = S.cooling ? 'He is cooling down: burn him now!' : 'Run through the gap in the ring, or roll through the ring. The hotter the bell, the faster he rings';
    },
    *phase2(e) { say(e, 'The bell cracks'); yield 0.9; },
    *script(e, S) {
      const U = UNIQUES.bell;
      if (S.heat >= 1) {
        for (let t = 6; t > 0 && dist(S.pool, e.pos) > 1.3;) { const dt = yield; t -= dt; step(e, S.pool.x, S.pool.z, e.speed * 2.1, dt); }
        S.cooling = true; sfx('cleanse'); FX.blast(e.pos.x, 1, e.pos.z, [0xffffff, 0xa8d8e8], 1.6);
        for (let t = U.cool; t > 0;) { const dt = yield; t -= dt; S.heat = Math.max(0, t / U.cool); if (Math.random() < dt * 20) spawnParticles(e.pos.x + rand(-1, 1), 0.6, e.pos.z + rand(-1, 1), 1, 0xe0f0f4, { tex: 'smoke', speed: 0.6, up: 2.4, life: 1.1, size: 0.6 }); }
        S.cooling = false; return;
      }
      const tolls = S.phase === 2 ? 2 : 1 + (S.heat > 0.55 ? 1 : 0);
      for (let i = 0; i < tolls; i++) {
        yield* cast(e, 0.85 - S.heat * 0.3, 'Toll');
        sfx('bossShot'); shake?.(0.3); flashRing(e.pos.x, e.pos.z, 2.4, 0xffb060, 0.3);
        const gapA = aimAt(e) + rand(-1.5, 1.5), o = { speed: U.ringSpeed * (1 + S.heat * 0.3), dmg: e.dmg * U.ringDmg, what: 'Toll of the bell', gapW: U.gap, color: S.heat > 0.6 ? 0xff5a1a : 0xffa050, max: Math.hypot(e.lair.w, e.lair.h) * 0.75 };
        wave(e, { ...o, gapA });
        if (S.phase === 2) { yield U.second; wave(e, { ...o, gapA: gapA + (Math.random() < 0.5 ? 1 : -1) * rand(0.7, 1.2) }); }
        yield* calm(e, 0.75 - S.heat * 0.35);
      }
      yield* approach(e, 4.3, 1.5, 1.2);
      if (dist(hero().pos, e.pos) < 5.4) yield* strike(e, { shape: 'cone', tell: 0.75, haste: 1 + S.heat * 0.25, r: 5.4, half: 1.15, dmg: U.hammer, what: 'Hammer on the chain', fx: sweepFx(e, 0xff8a3a) });
      else yield* strike(e, { shape: 'line', tell: 0.8, len: 12, width: 1.8, dmg: U.hammer, what: 'Thrown hammer', ranged: true, fx: (t) => { beamFx(0xff8a3a)(t); slamFx(0xff8a3a)({ x: t.x + Math.sin(t.angle) * 11, z: t.z + Math.cos(t.angle) * 11, r: 1.6 }); } });
      yield 0.45 - S.heat * 0.25;
    },
  },

  abbot: {
    float: true,
    setup(e, S) { S.dark = 0; S.fat = 1; S.braziers = around(e, 3, half(e) * 0.75, 1).map((b) => ({ ...b, mesh: meshes(e, PROPS.candle(true), b.x, b.z) })); },
    tick(e, S, dt) {
      const U = UNIQUES.abbot;
      if (S.dark > 0) {
        S.dark -= dt; e.takeMul = S.dark > U.relight - U.douse ? U.dousedTaken : 1.1;
        S.hint = 'His flame is out: no fire until it burns again'; S.meter = { k: 1 - S.dark / U.relight, label: 'The flame returns', color: '#ff9a2a' };
        if (S.dark <= 0) { say(e, 'The flame burns again'); sfx('burst'); }
      } else {
        S.hint = 'Wax slows you and he sets it alight. Shoot the flame on his head to put it out'; S.meter = null;
        if (!S.wick || S.wick.dead) S.wick = prop(e, { name: 'His flame', mesh: PROPS.wick(), x: e.pos.x, z: e.pos.z, r: 0.42, hp: U.wickHp, barY: 3.9, lift: 0, onBreak: () => { S.dark = U.relight; S.wick = null; if (e.telegraph) e.telegraph.dead = true; S.co = null; S.wait = U.douse; e.state = 'chase'; say(e, 'Doused!'); sfx('cleanse'); },
          follow: (q) => { q.pos.set(e.pos.x - Math.SQRT1_2 * (e.r + 0.35), 0, e.pos.z - Math.SQRT1_2 * (e.r + 0.35)); q.mesh.position.set(e.pos.x - q.pos.x, UNIQUES.abbot.height * e.scale + 0.1, e.pos.z - q.pos.z); } });
      }
      // wax he walks through makes him fatter and tougher
      for (const h of HZ) if (h.kind === 'wax' && !(h.burn > 0) && h.t > 1.5 && dist(h, e.pos) < h.r * 0.7) { h.life = 0; S.fat = Math.min(1.35, S.fat + 0.04); e.hp = Math.min(e.maxHp, e.hp + e.maxHp * U.feed); e.scale = S.fat; e._bs = S.fat; e.model.group.scale.setScalar(S.fat); }
      // braziers drip
      S.drip = (S.drip ?? 4) - dt; if (S.drip <= 0) { S.drip = 5; const b = pick(S.braziers), c = spot(e, 0.5, 2.5, b); pool(e, 'wax', c.x, c.z, U.poolR * 0.8, 14, { dmg: U.burn }); }
    },
    *phase2(e, S) { say(e, 'The flock walks'); yield* cast(e, 0.9); effigies(e, S); yield* calm(e, 0.6); },
    *script(e, S) {
      const U = UNIQUES.abbot;
      yield* cast(e, 0.55, 'Molten wax');
      const n = S.phase === 2 ? 4 : 3;
      for (let i = 0; i < n; i++) { const p = hero(), x = p.pos.x + (i ? rand(-2.4, 2.4) : 0), z = p.pos.z + (i ? rand(-2.4, 2.4) : 0); mark(e, { x, z, r: U.poolR, tell: 0.95, dmg: 0.7, what: 'Molten wax', ranged: true, fx: (t) => { pool(e, 'wax', t.x, t.z, U.poolR, 13, { dmg: U.burn }); spawnParticles(t.x, 0.3, t.z, 14, [0xf0d8a0, 0xffe8c0], { tex: 'drop', speed: 3.5, up: 3, life: 0.5 }); sfx('slam'); } }); yield 0.16; }
      yield* calm(e, 1.1);
      yield* approach(e, 5.5, 1.6);
      if (S.dark <= 0) {
        yield* strike(e, { shape: 'cone', tell: 0.85, r: 8, half: 0.5, dmg: 1.1, what: 'Breath of the wick', color: 0xff7a10, ranged: true, fx: (t) => {
          for (let i = 0; i < 40; i++) { const b = t.angle + rand(-t.half, t.half), r = rand(0.5, t.r); spawnParticles(t.x + Math.sin(b) * r, 0.7, t.z + Math.cos(b) * r, 1, [0xffb030, 0xff5a10], { tex: 'flame', speed: 1, up: 1.5, life: 0.5, size: 0.5 }); }
          sfx('burst'); const lit = HZ.filter((h) => h.kind === 'wax' && telegraphCovers(t, h.x, h.z, h.r));
          for (let i = 0; i < lit.length; i++) { const h = lit[i]; ignite(h, U.burnFor); for (const o of HZ) if (o.kind === 'wax' && !lit.includes(o) && Math.hypot(o.x - h.x, o.z - h.z) < o.r + h.r) lit.push(o); }
        } });
        if (S.phase === 2) for (const h of HZ) if (h.kind === 'wax' && Math.random() < 0.5) ignite(h, U.burnFor);
      }
      if (dist(hero().pos, e.pos) < 3.6 * e.scale) yield* strike(e, { tell: 0.75, r: 3.4 * e.scale, dmg: 1.4, what: 'Embrace', fx: slamFx(0xffc060) });
      yield 0.5;
      if (S.phase === 2 && S.minions.length < 1) effigies(e, S);
    },
  },

  tithe: {
    setup(e, S) { S.owed = []; S.debtors = []; S.backT = 0; S.spots = around(e, 3, half(e) * 0.8, 0.9); },
    tick(e, S, dt) {
      const U = UNIQUES.tithe;
      if (S.backT > 0 && (S.backT -= dt) <= 0 || !S.placed) { S.placed = true; for (const s of S.spots) { const mesh = PROPS.debtor(); const d = Math.hypot(e.lair.cx - s.x, e.lair.cz - s.z) || 1; mesh.rotation.y = Math.atan2((e.lair.cx - s.x) / d + 0.9, (e.lair.cz - s.z) / d + 0.9); /* begs towards the middle, his face to the camera */ prop(e, { name: 'Chained debtor', mesh, x: s.x, z: s.z, r: 0.5, hp: U.debtorHp, barY: 1.95, lure: false, colors: [0xffd24a, 0xffffff], sound: 'chest', onBreak: (q) => { payBack(e, S, q); if (!S.props.some((x) => !x.dead && x.name === 'Chained debtor' && x !== q)) S.backT = U.back; } }); } }
      for (const q of S.props) if (q.name === 'Chained debtor') { q.lure = S.owed.length > 0; q.mesh.userData.owe(q.lure); }
      S.dealt = 1 + S.owed.length * U.perGem;
      S.meter = { k: S.owed.length / U.maxTithe, label: `Owed: ${S.owed.length} of ${U.maxTithe} gems`, color: '#ffd24a' };
      S.hint = S.owed.length ? 'He holds your gems. Free a chained debtor to get one back' : 'Every hit he lands takes one of your gems until you win it back';
    },
    cleanup(e, S) { S.owed.length = 0; },
    *phase2(e, S) { say(e, 'The scales tip'); while (S.owed.length) payBack(e, S); yield 0.8; }, // everything he holds falls out: a fresh start
    *script(e, S) {
      const U = UNIQUES.tithe, take = () => tithe(e, S);
      yield* approach(e, 6.5, 1.5, 1.2);
      const jabs = S.phase === 2 ? U.lunges2 : 1;
      for (let i = 0; i < jabs; i++) {
        const a = aimAt(e, 0.15), len = 7.5;
        const ok = yield* strike(e, { shape: 'line', tell: i ? 0.45 : 0.62, len, width: 1.4, angle: a, dmg: U.lunge, what: 'Quill lunge', onHit: take, fx: beamFx(0xffd24a) });
        if (ok) for (let t = 0.14; t > 0;) { const dt = yield; t -= dt; moveCircle(e, Math.sin(a) * 34 * dt, Math.cos(a) * 34 * dt); }
      }
      yield 0.55;
      yield* cast(e, 0.45, 'Ink'); fan(e, 5, 0.2, { dmg: 0.7, speed: 9.5, color: 0x5a3a8a, core: 0xd0b0ff, what: 'Ink', onHero: take }); yield* calm(e, 0.5);
      if (S.phase === 2) { yield 0.2; yield* cast(e, 0.3); fan(e, 6, 0.2, { dmg: 0.7, speed: 9.5, color: 0x5a3a8a, core: 0xd0b0ff, what: 'Ink', onHero: take }); yield* calm(e, 0.4); }
      // the scales: one pan under the hero, in phase 2 the other beside him
      yield* cast(e, 0.35, 'The scales'); const p = hero(), a = aimAt(e);
      mark(e, { x: p.pos.x, z: p.pos.z, r: 2.9, tell: 0.95, dmg: U.scales, what: 'The scales', color: 0xffb020, onHit: take, fx: slamFx(0xffd24a, 1.2) });
      if (S.phase === 2) { yield 0.5; for (const s of [-1, 1]) mark(e, { x: p.pos.x + Math.cos(a) * 4.4 * s, z: p.pos.z - Math.sin(a) * 4.4 * s, r: 2.9, tell: 0.95, dmg: U.scales, what: 'The scales', color: 0xffb020, onHit: take, fx: slamFx(0xffd24a, 1.2) }); }
      yield* calm(e, S.phase === 2 ? U.rest2 : 1.4); // phase 2: time to shoot, or to free a debtor
    },
  },

  // ---------------------------------------------------------------- depth 6
  concord: {
    float: true, ownPhase: true,
    setup(e, S, old) { S.light = old?.light ?? 1; S.dark = old?.dark ?? 1; S.side = 'light'; S.turnT = UNIQUES.concord.turn; e.onDamage = (dmg) => { const k = S.side; S[k] = Math.max(0, S[k] - dmg / (e.maxHp / 2)); e.hp = (S.light + S.dark) * e.maxHp / 2; }; },
    tick(e, S, dt, p) {
      const U = UNIQUES.concord, other = S.side === 'light' ? 'dark' : 'light';
      if (S.carried) { S.carried = false; const g = Math.max(0, e.hp / (e.maxHp / 2) - S.light - S.dark) / 2; S.light = Math.min(1, S.light + g); S.dark = Math.min(1, S.dark + g); e.hp = (S.light + S.dark) * e.maxHp / 2; } // what she healed at home goes to both halves
      S.turnT -= dt;
      if (S.light > 0 && S.dark > 0) { S.mendT = 0; if (S.turnT <= 0 && e.state === 'chase') { S.side = other; S.turnT = U.turn; say(e, S.side === 'light' ? 'Heaven faces you' : 'Hell faces you', S.side === 'light' ? '#fff0b0' : '#ff6a5a'); sfx('ghostGlide'); } }
      else {
        if (S[S.side] <= 0) { S.side = other; S.turnT = U.turn; }
        S.mendT = (S.mendT || 0) + dt;
        if (S.mendT >= U.mend) { S.mendT = 0; const k = S.light > 0 ? 'dark' : 'light'; S[k] = U.mendTo; e.hp = (S.light + S.dark) * e.maxHp / 2; say(e, 'Sewn back together'); sfx('heal'); flashRing(e.pos.x, e.pos.z, 3, 0xffffff, 0.5); }
      }
      e.yaw = (e.yaw || 0) + ((S.side === 'light' ? 0.7 : -0.7) - (e.yaw || 0)) * Math.min(1, dt * 5);
      e.ring.userData.disc.material.color.setHex(S.side === 'light' ? 0xfff0b0 : 0xff2a2a);
      S.bars = [{ k: S.light, color: 'linear-gradient(90deg,#c8a040,#fff4c8)' }, { k: S.dark, color: 'linear-gradient(90deg,#5a0010,#ff3a2a)' }];
      S.hint = S.mendT > 0 ? 'Finish the other half before it sews the dead one back on!' : 'You hurt the half that faces you. Bring both down together';
      S.meter = S.mendT > 0 ? { k: S.mendT / U.mend, label: 'Mending', color: '#ffffff' } : null;
      if (S.phase === 1 && S.light <= UNIQUE.phase2 && S.dark <= UNIQUE.phase2) toPhase2(e, S);
      if (S.seam) {
        const h = S.seam; h.warm -= dt; h.a += U.seamTurn * dt * h.dir; h.mesh.position.set(e.pos.x, 0.08, e.pos.z); h.mesh.rotation.y = h.a; h.mesh.material.opacity = h.warm > 0 ? 0.15 + Math.sin(S.t * 16) * 0.1 : 0.55 + Math.sin(S.t * 9) * 0.1; h.tick -= dt;
        const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, off = Math.abs(dx * Math.cos(h.a) - dz * Math.sin(h.a)), along = Math.abs(dx * Math.sin(h.a) + dz * Math.cos(h.a));
        if (h.warm <= 0 && h.tick <= 0 && off < 0.75 && along < h.len / 2) { h.tick = 0.6; hurt(e, U.seam, 'The open seam'); }
      }
    },
    cleanup(e, S) { dispose(S.seam?.mesh); S.seam = null; e.yaw = 0; },
    *phase2(e, S) { say(e, 'The seam opens'); const len = Math.hypot(e.lair.w, e.lair.h), m = lineMesh(len, 1.3, 0xc070ff, 0.2); G.levelGroup.add(m); S.seam = { mesh: m, a: aimAt(e) + 1.2, len, dir: Math.random() < 0.5 ? 1 : -1, warm: 1.6, tick: 0 }; yield 1.4; },
    *script(e, S) {
      const U = UNIQUES.concord;
      yield* hover(e, 5.5, S.phase === 2 ? 0.6 : 1);
      if (S.side === 'light') {
        yield* strike(e, { shape: 'line', tell: 0.8, len: 16, width: 1.7, dmg: U.beam, what: 'Holy beam', color: 0xffe08a, ranged: true, fx: beamFx(0xfff0b0) });
        const a = aimAt(e); for (const o of [-0.4, 0, 0.4]) mark(e, { shape: 'line', tell: 0.7, len: 16, width: 1.3, angle: a + o, dmg: U.beam * 0.85, what: 'Holy beam', color: 0xffe08a, ranged: true, fx: beamFx(0xfff0b0) });
        yield* cast(e, 0.7); yield* calm(e, 0.5);
        fan(e, 7, 0.22, { dmg: 0.6, speed: 7, color: 0xffe08a, what: 'Light' }); yield 0.7;
      } else {
        yield* approach(e, 5.5, 1.2, 1.3);
        yield* strike(e, { shape: 'cone', tell: 0.8, r: 8.5, half: 0.55, dmg: U.cone, what: 'Hellfire', ranged: true, fx: (t) => { for (const [r, o] of [[3, 0], [5.6, -0.3], [5.6, 0.3]]) pool(e, 'fire', t.x + Math.sin(t.angle + o) * r, t.z + Math.cos(t.angle + o) * r, 1.4, 3.5, { dmg: 0.4 }); sfx('burst'); FX.blast(t.x + Math.sin(t.angle) * 3, 0.6, t.z + Math.cos(t.angle) * 3, [0xff5a10, 0xffb030], 1.6); } });
        yield 0.35;
        for (let i = 0; i < 3; i++) { const p = hero(); mark(e, { x: p.pos.x, z: p.pos.z, r: 1.9, tell: 0.75, dmg: 0.9, what: 'Hellfire', fx: slamFx(0xff5a10, 0.7) }); yield 0.35; }
        yield 0.8;
      }
    },
  },

  warden: {
    setup(e, S) { S.lamps = []; S.relightT = 0; },
    tick(e, S, dt) {
      const U = UNIQUES.warden;
      if (S.relightT > 0) S.relightT -= dt;
      if (S.relightT <= 0 && !S.props.some((q) => !q.dead)) {
        S.relightT = 1e9;
        for (let i = 0; i < U.lanterns; i++) { const off = i / U.lanterns * PI2; prop(e, { name: 'Lantern with an angel', mesh: PROPS.lantern(0xe8f0ff), x: e.pos.x, z: e.pos.z, r: 0.36, hp: U.lanternHp, barY: 1.8, lure: 'some', colors: [0xffffff, 0xfff0b0], onBreak: (q) => { freeAngel(e, S, q); if (!S.props.some((x) => !x.dead && x !== q)) S.relightT = U.relight; },
          follow: (q) => { const a = off + S.t * 0.7; q.pos.set(e.pos.x + Math.sin(a) * 2.3, 0, e.pos.z + Math.cos(a) * 2.3); } }); }
      }
      const n = S.props.length; S.meter = { k: n / U.lanterns, label: `${n} lanterns`, color: '#e8f0ff' };
      S.hint = 'Shoot a lantern: the angel inside attacks whoever stands closest. Holy light burns you both';
    },
    *phase2(e, S) { say(e, 'Every lamp opens'); yield* cast(e, 1.1); for (const q of [...S.props]) if (!q.dead) { q.hp = 0; q.dead = true; q.onDeath(); q.onDeath = null; } yield* calm(e, 0.7); },
    *script(e, S) {
      const U = UNIQUES.warden, d = dist(hero().pos, e.pos);
      if (d > 5.6) {
        const ok = yield* strike(e, { shape: 'line', tell: 0.7, len: 14, width: 1.3, dmg: U.hook, what: 'Chain hook', ranged: true, fx: beamFx(0xc0b0a0), onHit: () => { const p = hero(), a = ang(e.pos.x - p.pos.x, e.pos.z - p.pos.z), k = dist(e.pos, p.pos) * 7; p.kbx = Math.sin(a) * k; p.kbz = Math.cos(a) * k; S.hooked = true; sfx('trapSnap'); } });
        if (ok && S.hooked) { S.hooked = false; yield* strike(e, { tell: 0.75, r: 3.6, dmg: U.slam, what: 'Lamp slam', fx: slamFx(0xffb060, 1.3) }); yield 0.7; return; }
        yield* approach(e, 5, 1.6, 1.3);
      }
      for (let i = 0; i < (S.phase === 2 ? 3 : 2); i++) { yield* strike(e, { shape: 'cone', tell: i ? 0.58 : 0.85, r: 6.4, half: 1.2, dmg: U.sweep, what: 'Lantern chain', fx: sweepFx(e, 0xffe0a0) }); yield 0.15; }
      yield 0.6;
      yield* cast(e, 0.5, 'Sparks'); fan(e, S.phase === 2 ? 9 : 6, 0.24, { dmg: 0.65, speed: 7.5, color: 0xff8a30, what: 'Sparks of the forge' }); yield* calm(e, 0.7);
    },
  },

  pilgrim: {
    setup(e, S) { S.got = 0; S.stag = 0; S.aura = 0; S.shafts = []; e.onDamage = () => { S.stag = Math.min(1, S.stag + 0.22); }; newShaft(e, S); },
    tick(e, S, dt) {
      const U = UNIQUES.pilgrim;
      S.stag = Math.max(0, S.stag - dt * 0.55); S.aura = Math.max(0, S.aura - dt);
      if (S.aura > 0) { e.takeMul = U.auraTaken; if (Math.random() < dt * 14) spawnParticles(e.pos.x + rand(-0.8, 0.8), 0.4, e.pos.z + rand(-0.8, 0.8), 1, 0xfff0b0, { speed: 0.4, up: 2.5, grav: -1, life: 0.7, size: 0.1 }); }
      S.dealt = S.aura > 0 ? 1.2 : 1;
      if (e.snareT > 0 && S.shafts[0]) { const s = S.shafts[0], a = ang(e.pos.x - s.x, e.pos.z - s.z); moveCircle(e, Math.sin(a) * 1.6 * dt, Math.cos(a) * 1.6 * dt); } // the snare drags it back
      for (const s of S.shafts) if (dist(s, e.pos) < 1.5) {
        const k = U.reach[Math.min(S.got, U.reach.length - 1)]; S.got++; e.hp = Math.min(e.maxHp, e.hp + e.maxHp * k); S.aura = U.aura;
        say(e, `The light heals it (${Math.round(k * 100)} %)`, '#fff0b0'); sfx('heal'); FX.rise?.(e.pos.x, e.pos.z, [0xfff0b0, 0xffffff], 40, 1.2);
        unmesh(e, s.mesh); S.shafts = S.shafts.filter((x) => x !== s); newShaft(e, S); break;
      }
      const near = S.shafts.reduce((m, s) => Math.min(m, dist(s, e.pos)), 99);
      S.meter = { k: 1 - clamp(near / 14, 0, 1), label: `${Math.max(0, near - 1.5).toFixed(0)} m to the light`, color: '#ffe08a' };
      S.hint = 'It heals when it reaches the light. Your hits slow it, a snare drags it back';
    },
    *phase2(e, S) { say(e, 'A second light'); newShaft(e, S); yield 0.7; },
    *script(e, S) {
      const U = UNIQUES.pilgrim;
      for (let t = 1.7; t > 0;) {
        const dt = yield; t -= dt; const s = S.shafts.slice().sort((a, b) => dist(a, e.pos) - dist(b, e.pos))[0]; if (!s) break;
        const p = hero(), a = ang(s.x - e.pos.x, s.z - e.pos.z), block = dist(p.pos, e.pos) < 3.4 && Math.abs(angDiff(aimAt(e), a)) < 1.1;
        if (block) break;
        step(e, s.x, s.z, e.speed * (1 - U.stagger * S.stag), dt);
      }
      if (dist(hero().pos, e.pos) < 4) { yield* strike(e, { shape: 'cone', tell: 0.7, r: 4.6, half: 1.25, dmg: U.sweep, what: 'Staff sweep', fx: sweepFx(e, 0xffd060) }); yield 0.2; return; }
      // the reliquary spills candles
      if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: 'Falling candles' });
      const n = U.bombs + (S.phase === 2 ? 2 : 0);
      for (let i = 0; i < n; i++) { const p = hero(), x = p.pos.x + (i ? rand(-2.6, 2.6) : 0), z = p.pos.z + (i ? rand(-2.6, 2.6) : 0); mark(e, { x, z, r: 1.9, tell: 0.95, dmg: U.bomb, what: 'Falling candle', ranged: true, fx: (t) => { slamFx(0xffb040, 0.7)(t); pool(e, 'fire', t.x, t.z, 1.2, 2.2, { dmg: 0.35 }); } }); }
      if ((S.volley = !S.volley)) { yield 0.3; fan(e, 3 + S.phase, 0.18, { dmg: U.bolt, speed: 8.5, color: 0xffd060, what: 'Sun of the staff' }); }
    },
  },

  // ---------------------------------------------------------------- depth 8
  recorder: {
    float: true,
    setup(e, S) { S.tape = []; S.ghosts = []; },
    tick(e, S, dt, p) {
      const U = UNIQUES.recorder;
      S.recT = (S.recT || 0) - dt; S.inkT = (S.inkT || 0) - dt;
      for (const pr of G.projs) if (pr.owner === 'p' && !pr._rec) { pr._rec = true; if (!(S.shotT > 0)) { S.shotT = U.echoEvery; S.cue = pr.a; } }
      S.shotT = (S.shotT || 0) - dt;
      if (p.atkT > 0 && !S.wasAtk) S.cue = p.face; S.wasAtk = p.atkT > 0;
      if (S.recT <= 0) { S.recT = 0.1; S.tape.push({ t: S.t, x: p.pos.x, z: p.pos.z, a: p.face, shot: S.cue ?? null }); S.cue = null; if (S.tape.length > 160) S.tape.shift(); }
      const want = S.phase === 2 ? [U.delay, U.delay * 1.75] : [U.delay];
      want.forEach((lag, i) => {
        const g = (S.ghosts[i] ??= { mesh: null, last: -1 }), at = S.t - lag;
        if (at < (S.tape[0]?.t ?? 0)) return;
        if (!g.mesh) { g.mesh = meshes(e, echoMesh(p), p.pos.x, p.pos.z); sfx('ghostGlide'); }
        let c = null; for (const f of S.tape) { if (f.t > at) break; c = f; if (f.t > g.last) { g.last = f.t; if (f.shot !== null) { if (p.path === 'sword') { mark(e, { x: f.x + Math.sin(f.shot), z: f.z + Math.cos(f.shot), r: 1.7, tell: 0.3, dmg: U.echoShot * 1.4, what: 'Your own blade', color: 0xa8c8ff }); } else shot(e, f.x, f.z, f.shot, { dmg: U.echoShot, speed: 12, life: 1.3, r: 0.2, color: 0x8ab0ff, core: 0xffffff, what: 'Your own shot' }); } } }
        if (c) { const m = g.mesh; m.position.x += (c.x - m.position.x) * Math.min(1, dt * 14); m.position.z += (c.z - m.position.z) * Math.min(1, dt * 14); m.rotation.y = c.a;
          // it writes as it walks: the hero's old way burns
          if (!g.ink || Math.hypot(c.x - g.ink.x, c.z - g.ink.z) >= U.trailStep) { g.ink = { x: c.x, z: c.z }; pool(e, 'script', c.x, c.z, U.trailR, U.trailFor[S.phase - 1] ?? U.trailFor[0], { dmg: U.trail }); idea(e, 'It writes your path', 'Where you ran, the script burns. Do not cross your own trail.'); }
        }
      });
      S.hint = `It writes down what you do. ${S.phase === 2 ? 'Two echoes walk' : 'Your echo walks'} your path ${U.delay} s later: the script burns, and it fires your own shots`;
      S.meter = null;
    },
    *phase2(e) { say(e, 'A second copy'); yield 0.8; },
    *script(e, S) {
      const U = UNIQUES.recorder;
      yield* hover(e, 6.5, 1.1);
      yield* cast(e, 0.6, 'Quills');
      for (let i = 0; i < (S.phase === 2 ? 4 : 3); i++) { fan(e, 3, 0.13, { dmg: U.quill, speed: 11, color: 0xffe08a, r: 0.2, what: 'Quill', angle: aimAt(e, i * 0.12) }); yield 0.28; }
      yield* calm(e, 0.7);
      yield* cast(e, 0.8, 'Ring of quills');
      const n = U.ringShots, gap = Math.floor(rand(0, n)), skip = 2; for (let i = 0; i < n; i++) { if ((i - gap + n) % n <= skip) continue; shot(e, e.pos.x, e.pos.z, i / n * PI2, { dmg: U.ringDmg, speed: 6, life: 3.2, color: 0xfff0b0, what: 'Ring of quills' }); } sfx('bossShot'); flashRing(e.pos.x, e.pos.z, 2.5, 0xfff0b0, 0.4);
      yield* calm(e, 0.6);
      if (dist(hero().pos, e.pos) < 4.5) yield* strike(e, { tell: 0.7, r: 4, dmg: 1.4, what: 'Closing the book', fx: slamFx(0xfff0b0) });
      else { const a = aimAt(e); for (const o of [-0.5, 0, 0.5]) mark(e, { shape: 'line', tell: 0.8, len: 15, width: 1.2, angle: a + o, dmg: 1.1, what: 'Struck out', color: 0xffd060, ranged: true, fx: beamFx(0xfff0b0) }); yield* cast(e, 0.8); }
      yield* calm(e, 0.7);
    },
  },

  nurse: {
    float: true,
    setup(e, S) { S.sleep = 0; S.lx = null; },
    tick(e, S, dt, p) {
      const U = UNIQUES.nurse, v = S.lx === null ? 9 : Math.hypot(p.pos.x - S.lx, p.pos.z - S.lz) / Math.max(1e-3, dt), k = Math.min(1, dt * 4) / Math.max(1e-3, dt); if (S.lx !== null) { S.mx = (S.mx || 0) * (1 - Math.min(1, dt * 4)) + (p.pos.x - S.lx) * k; S.mz = (S.mz || 0) * (1 - Math.min(1, dt * 4)) + (p.pos.z - S.lz) * k; } S.lx = p.pos.x; S.lz = p.pos.z;
      S.v = (S.v ?? 5) + (v - (S.v ?? 5)) * Math.min(1, dt * 5);
      const lulled = p.dodgeT <= 0 && HZ.some((h) => h.kind === 'lull' && h.t > 0.3 && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < h.r);
      if (p.sleepT > 0) { S.sleep = 0; } else if (lulled) S.sleep += U.lull * dt; else if (S.v < U.still) S.sleep += U.fill * (S.phase === 2 ? 1.35 : 1) * dt; else S.sleep = Math.max(0, S.sleep - U.drain * dt);
      if (S.sleep >= 1) { S.sleep = 0; p.sleepT = U.sleep; if (CL.on) logEvent({ k: 'event', id: foeId(e), what: lulled ? 'Asleep (pink circle)' : 'Asleep (stood still)' }); dmgNum(p.pos, 'Asleep…', '#ffb0e0', true); sfx('ghostFlicker'); spawnParticles(p.pos.x, 1.6, p.pos.z, 12, [0xffb0e0, 0xffffff], { speed: 0.8, up: 1.4, life: 1.2, size: 0.14 }); }
      S.meter = { k: p.sleepT > 0 ? 1 : S.sleep, label: p.sleepT > 0 ? 'Asleep' : 'Sleep', color: 'linear-gradient(90deg,#7a4a9a,#ff9ad8)' };
      S.hint = lulled ? 'Out of the pink circle, it puts you to sleep!' : 'Pink circles and standing still put you to sleep: roll through or run around. Break a cradle before it hatches';
    },
    *phase2(e) { say(e, 'She sings faster'); yield 0.8; },
    *script(e, S) {
      const U = UNIQUES.nurse, fast = S.phase === 2 ? 1.2 : 1;
      if (S.minions.length < U.cap - 1 && !S.props.some((q) => !q.dead)) {
        yield* cast(e, 0.7, 'Rocks a cradle');
        for (let i = 0; i < S.phase; i++) { const c = spot(e, 3, half(e) * 0.85); cradle(e, S, c); }
        yield* calm(e, 0.5);
      }
      yield* hover(e, 6, 0.7);
      yield* cast(e, 0.5, 'Lullaby');
      // sung onto the ground where the hero is and where they are heading
      idea(e, 'She sings the floor asleep', 'Pink circles make you drowsy even while you run. Roll through or go around.');
      for (let i = 0; i < (U.lulls[S.phase - 1] ?? U.lulls[0]); i++) { const p = hero(), c = i ? spot(e, 2.5, 5, p.pos) : inLair(e, p.pos.x + (S.mx || 0) * 0.9, p.pos.z + (S.mz || 0) * 0.9, 1.4); mark(e, { x: c.x, z: c.z, r: U.lullR, tell: 0.9, color: 0xff7ac8, what: 'Lullaby', fx: (t) => { pool(e, 'lull', t.x, t.z, U.lullR, U.lullFor); sfx('dustChime'); } }); }
      for (let k = 0; k < (S.phase === 2 ? 3 : 2); k++) { const n = 9, off = rand(0, 1); for (let i = 0; i < n; i++) shot(e, e.pos.x, e.pos.z, off + i / n * PI2, { dmg: U.note, speed: 4.8 * fast, life: 3.6, homing: 0.35, color: 0xff9ad8, what: 'Lullaby' }); sfx('dustChime'); yield 0.55 / fast; }
      yield* calm(e, 0.5);
      yield* cast(e, 0.6, 'Hush'); const o = { speed: 6 * fast, dmg: e.dmg * 1, what: 'Hush', gapW: 1.3, color: 0xffb0e0, max: Math.hypot(e.lair.w, e.lair.h) * 0.7 }; wave(e, { ...o, gapA: aimAt(e) + rand(-1.3, 1.3) }); sfx('choirInhale'); yield* calm(e, 0.7);
      const near = yield* approach(e, 3, 1.1, 1.5);
      if (near) for (let i = 0; i < 2; i++) yield* strike(e, { shape: 'cone', tell: i ? 0.42 : 0.6, r: 4, half: 0.95, dmg: U.slap, what: 'Porcelain hands', fx: sweepFx(e, 0xffffff) });
      else { const p = hero(); for (let i = 0; i < 3; i++) { mark(e, { x: p.pos.x, z: p.pos.z, r: 1.9, tell: 0.8, dmg: 1, what: 'Tuck in', fx: slamFx(0xffb0e0, 0.7) }); yield 0.35; } }
      yield 0.6;
    },
  },

  herald: {
    float: true,
    setup(e, S) { S.R = Math.min(half(e), 11); S.R0 = S.R; S.lowT = 0; },
    tick(e, S, dt) {
      const U = UNIQUES.herald;
      if (S.R <= U.min + 0.05) { S.lowT += dt; if (S.lowT > U.regrow) { S.lowT = 0; S.R = S.R0; edge(e, S); say(e, 'The bridges return', '#a8c0ff'); } }
      S.meter = { k: (S.R - U.min) / Math.max(1, S.R0 - U.min), label: 'Ground left', color: '#a8c0ff' };
      S.hint = S.phase === 2 ? 'The blast comes back from the edge. Broken ground drops you, a roll carries you over' : 'Leave the cone: the ground under it breaks away for a while. A roll carries you over';
    },
    *phase2(e) { say(e, '…', '#ffd060'); yield 0.8; },
    *script(e, S) {
      const U = UNIQUES.herald, fast = S.phase === 2 ? 1.12 : 1;
      if (!S.edge) edge(e, S);
      // drifts around the middle so the blast has somewhere to push
      for (let t = 0.9; t > 0;) { const dt = yield; t -= dt; const c = e.lair, d = Math.hypot(e.pos.x - c.cx, e.pos.z - c.cz); if (d > 2.2) step(e, c.cx, c.cz, e.speed * 1.6, dt, false); else step(e, c.cx + Math.sin(S.t * 0.6) * 2, c.cz + Math.cos(S.t * 0.6) * 2, e.speed, dt, false); turn(e, aimAt(e), dt); }
      const a = aimAt(e);
      yield* strike(e, { shape: 'cone', tell: 1, haste: fast, r: 15, half: U.half, angle: a, dmg: U.blast, what: 'The last trumpet', ranged: true, color: 0xffa030,
        fx: (t, hit) => {
          sfx('bossRoar'); shake?.(0.6); for (let r = 1.5; r < 13; r += 1.3) spawnParticles(t.x + Math.sin(t.angle) * r, 0.9, t.z + Math.cos(t.angle) * r, 5, [0xffe0a0, 0xffffff], { speed: 4, up: 1, life: 0.5, size: 0.16, spread: r * 0.35 });
          const p = hero(); if (hit && p.iframes <= 0) S.push = true;
          if (S.R > U.min) { S.R = Math.max(U.min, S.R - U.step); edge(e, S); }
          breach(e, t.x, t.z, t.angle, t.half, S.R + 1, U.breachFor[S.phase - 1] ?? U.breachFor[0]); idea(e, 'The ground breaks', 'Every blast tears a piece out of the island. Get off it before it falls.');
        }, onHit: () => { const p = hero(); p.kbx = Math.sin(a) * U.push; p.kbz = Math.cos(a) * U.push; } });
      if (S.phase === 2) { // comes back from where the cone met the edge
        const c = e.lair, x = c.cx + Math.sin(a) * S.R, z = c.cz + Math.cos(a) * S.R, p = hero(), b = ang(p.pos.x - x, p.pos.z - z);
        for (const o of [-0.28, 0.28]) mark(e, { shape: 'line', x, z, angle: b + o, tell: 0.75, len: S.R * 2.2, width: 1.7, dmg: U.bounce, what: 'The echo of the trumpet', ranged: true, color: 0xffa030, fx: beamFx(0xffe0a0) });
        yield 0.5;
      }
      yield 0.5;
      yield* cast(e, 0.5, 'Black feathers'); for (let k = 0; k < 2 + (S.phase === 2 ? 1 : 0); k++) { fan(e, 7, 0.24, { dmg: U.feather, speed: 7.5, color: 0x9a6aff, core: 0xe0d0ff, what: 'Black feathers', angle: aimAt(e) + (k % 2 ? 0.12 : 0) }); yield 0.45; }
      yield* calm(e, 0.6);
      if (dist(hero().pos, e.pos) < 4) yield* strike(e, { tell: 0.75, r: 3.8, dmg: 1.4, what: 'Six wings', fx: slamFx(0x9a6aff) });
      else { yield* cast(e, 0.6, 'The call'); wave(e, { speed: 6.5, dmg: e.dmg, what: 'The call', gapA: aimAt(e) + rand(-1.3, 1.3), gapW: 1.35, color: 0xffd060, max: S.R + 1 }); yield* calm(e, 0.7); }
      yield 0.4;
    },
  },
};

// ---------------------------------------------------------------- parts of single fights
function pod(e, S, U) { // the Rootwife's seed: a warning, then a grub
  const c = spot(e, 1.5, 4, hero().pos), m = meshes(e, PROPS.egg(), c.x, c.z);
  mark(e, { x: c.x, z: c.z, r: 1.1, tell: 1.6, dmg: 0.6, what: 'Seed pod', color: 0x8aff5a, fx: () => { unmesh(e, m); summon(e, 'swarmer', c.x, c.z, { cap: U.cap, hp: 0.55, name: 'Root grub', skin: 'forest', colors: [0x8aff5a, 0x5a4a2a] }); } });
}
function* swarm(e, S) { // the Moth Bride comes apart and gathers again where it is brightest
  e.invuln = e.ghost = true; e.lift = -5; say(e, 'She scatters'); sfx('ghostGlide'); FX.blast(e.pos.x, 1.2, e.pos.z, [0xe8dcc0, 0xb8a888], 1.4);
  let tick = 0, snuffed = false;
  for (let t = 2.6; t > 0;) {
    const dt = yield; t -= dt; tick -= dt; const p = hero(); step(e, p.pos.x, p.pos.z, 4.1, dt);
    spawnParticles(e.pos.x + rand(-1, 1), rand(0.5, 1.8), e.pos.z + rand(-1, 1), 2, [0xe8dcc0, 0xc8b890, 0x8a7a68], { speed: 1.6, up: 0.5, life: 0.45, size: 0.16 });
    if (tick <= 0 && dist(p.pos, e.pos) < 1.5) { tick = 0.8; hurt(e, 0.6, 'The swarm'); }
    for (const c of S.candles) if (!snuffed && c.lit && dist(c, e.pos) < 1.4) { c.lit = false; snuffed = true; sfx('ghostFlicker'); } // it puts out the first light it flies over
  }
  const p = hero(), lit = S.candles.filter((c) => c.lit).sort((a, b) => dist(a, p.pos) - dist(b, p.pos))[0], at = lit ? nearFree(lit.x + 1, lit.z + 1) : spot(e, 0, 4);
  e.pos.x = at.x; e.pos.z = at.z; mark(e, { x: at.x, z: at.z, r: 3, tell: 0.9, dmg: 1.2, what: 'Gathering', fx: slamFx(0xe8dcc0) }); yield 0.9;
  e.lift = 0; e.invuln = e.ghost = false; yield 1.6;
}
function effigies(e, S) {
  const U = UNIQUES.abbot;
  for (let i = 0; i < U.effigies; i++) { const c = spot(e, 1.5, 4, e.pos); summon(e, 'warrior', c.x, c.z, { cap: 4, hp: U.effigyHp * 0.5, speed: 0.6, name: 'Wax effigy', colors: [0xf0d8a0, 0xffe8c0], onDeath: (m) => pool(e, 'wax', m.pos.x, m.pos.z, U.poolR, 12, { dmg: U.burn }) }); }
}
// gems he takes stay in their sockets but give nothing (entities.js socketGems skips G.darkGems), so a save, a death or
// a reload can never lose one
function tithe(e, S) {
  const p = hero(), dark = (G.darkGems ??= new Set()), all = [];
  if (S.owed.length >= UNIQUES.tithe.maxTithe) return;
  for (const it of Object.values(p.eq)) for (const g of it?.gems || []) if (g && !dark.has(g)) all.push(g);
  if (!all.length) return;
  const g = pick(all); dark.add(g); S.owed.push(g); computeStats();
  dmgNum(p.pos, `${g.name} taken`, '#ffd24a', true); sfx('dustChime');
  spawnParticles(p.pos.x, 1, p.pos.z, 14, [0xffd24a, 0xffffff], { tex: 'star', speed: 3, up: 2, life: 0.6 });
}
function payBack(e, S, q) {
  const g = S.owed.shift(); if (!g) { spawnPickup('hp', q.pos.x, q.pos.z); return; }
  G.darkGems?.delete(g); computeStats(); dmgNum(hero().pos, `${g.name} returned`, '#9dffb0', true); sfx('pickValuable');
}
// the Warden's prisoner: goes for whoever is closest, its jailer included
function freeAngel(e, S, q) {
  const U = UNIQUES.warden; pool(e, 'holy', q.pos.x, q.pos.z, 1.7, 6, { dmg: U.pool });
  summon(e, 'swarmer', q.pos.x, q.pos.z, { cap: 6, hp: U.angelHp, skin: 'heaven', name: 'Freed angel', colors: [0xffffff, 0xfff0b0], mind: (m, dt) => {
    const p = hero(), dh = dist(m.pos, p.pos), de = dist(m.pos, e.pos);
    if (e.dead || dh < de - 0.5) return false;
    m.state = 'chase'; if (de > e.r + 0.9) step(m, e.pos.x, e.pos.z, m.speed, dt);
    else { m.biteT = (m.biteT ?? 0.5) - dt; turn(m, ang(e.pos.x - m.pos.x, e.pos.z - m.pos.z), dt); if (m.biteT <= 0) { m.biteT = 1; damageEnemy(e, e.maxHp * U.bite, 'myth', { noMod: true, noKb: true, skill: 'angel' }); slashArc(m.pos.x, m.pos.z, m.face, 1.3, 1.6, 0xfff0b0); } }
    return true;
  } });
}
function newShaft(e, S) {
  let best = null, bd = -1; for (let i = 0; i < 10; i++) { const c = spot(e, half(e) * 0.5, half(e) * 1.1), d = Math.min(dist(c, e.pos), ...S.shafts.map((s) => dist(s, c) + 2)); if (d > bd) { bd = d; best = c; } }
  S.shafts.push({ ...best, mesh: meshes(e, PROPS.shaft(), best.x, best.z) });
}
function cradle(e, S, c) {
  const U = UNIQUES.nurse, q = prop(e, { name: 'Cradle', mesh: PROPS.cradle(), x: c.x, z: c.z, r: 0.7, hp: U.cradleHp, barY: 1.95, colors: [0xffffff, 0xffa8e0] });
  q.follow = () => { if (q.t < U.hatch) return; q.onDeath = null; q.dead = true; sfx('porcelain'); for (let i = 0; i < 2; i++) summon(e, 'swarmer', c.x + rand(-0.6, 0.6), c.z + rand(-0.6, 0.6), { cap: U.cap, hp: 0.9, skin: 'heaven', name: 'Faceless cherub', colors: [0xffffff, 0xffa8e0] }); };
}
const edge = (e, S) => setEdge(e, S, S.R, { mode: 'fall', dmg: UNIQUES.herald.fall, what: 'The fall', color: 0x05040c, opacity: 0.3, rim: 0xa8c0ff, warm: 1.1 });

// ---------------------------------------------------------------- the end of one (entities.js killEnemy)
export function onUniqueDeath(e) {
  const U = UNIQUES[e.unique], p = G.player, L = G.level;
  if (e.telegraph) e.telegraph.dead = true;
  endFight(e);
  for (let i = G.projs.length - 1; i >= 0; i--) if (G.projs[i].owner === 'e') G.projs[i].life = 0;
  if (e.S.prevTrack) setTrack(e.S.prevTrack);
  flashRing(e.pos.x, e.pos.z, 7, EMBER, 0.9); spawnParticles(e.pos.x, 1.2, e.pos.z, 70, [EMBER, 0xffffff, 0xffd860], { speed: 7, up: 6, life: 1.2 }); shake?.(0.7); sfx('victory');
  dmgNum(e.pos, 'Slain!', '#ffb07a', true);
  showBanner(`${U.name} is no more`, e.unique === 'pilgrim' ? '“It was empty, wasn’t it.”' : U.epithet);
  G.run.uniquesSlain = (G.run.uniquesSlain || 0) + 1;
  if (G.lab) return;
  const legs = payLegendaries(e, L);
  const at = () => [e.pos.x + rand(-1, 1), e.pos.z + rand(-1, 1)];
  for (let i = 0; i < UNIQUE.items; i++) spawnPickup('item', ...at(), rollLoot(lootLevel(L) + 1, p.path));
  spawnPickup('hp', ...at()); spawnPickup('mana', ...at());
  const deep = G.deepest || L;
  const drop = (say, wait) => {
    const g = makeLegendaryGem(deep, legendaryTierFor(deep)); spawnPickup('item', ...at(), g);
    setTimeout(() => toast(`${say} ${g.name}`, 'gold'), wait);
    if (CL.on) logEvent({ k: 'event', id: foeId(e), what: `Dropped legendary ${g.name}` });
  };
  if (legs.own) drop(`Legendary! ${U.name} dropped`, 450);
  else spawnPickup('item', ...at(), makeGem(lootLevel(L), Math.max(altarGemCap(deep), gemTopTier(lootLevel(L)))));
  if (legs.all) setTimeout(() => toast(`All ${UNIQUE_DEPTHS.length} old ones of ${RUN.diff.name} have fallen`, 'boss'), 1200);
  if (legs.last) drop('One more legendary for felling them all:', 1900);
}
// What this death pays in legendaries, and the record of it. Only a boss that lives on its depth counts (not one put
// down with F7), and each depth once per difficulty. A reset depth pays too: its boss can't be farmed.
function payLegendaries(e, L) {
  const none = { own: false, all: false, last: false };
  if (!e.home4run) return none;
  const u = (G.run.uniques ??= { seen: {}, dead: {} }), again = !!u.dead[deadKey(L)];
  u.dead[deadKey(L)] = e.unique;
  if (again || !UNIQUE_DEPTHS.includes(L)) return none;
  const draw = uniqueLoot(), all = UNIQUE_DEPTHS.every((d) => u.dead[deadKey(d)]);
  const own = draw.on.includes(L); if (own) countLegendary();
  const last = all && lastPays(draw, legendariesFound()); if (last) countLegendary();
  return { own, all, last };
}
