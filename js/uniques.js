// Unique bosses (ADR 0088): four optional foes, one for each of the depths 2, 4, 6 and 8, a tier above the Uber
// Elites. Each has a gimmick of its own, two phases and a line to say; the bar at the top of the screen names the
// gimmick, because we never hide from the player what they can do. Every difficulty has the same four. There were twelve,
// three per depth; Chris kept the best one of each (ADR 0151), the others live on in the git history.
//
// How a fight is written: a boss is an ordinary entry of G.enemies with `unique: id`; entities.js hands it to
// stepUnique() instead of the common AI. Its moves are a generator (`script`) that yields the seconds to wait (nothing
// = one frame); `tick` runs every frame beside it for what goes on in parallel (meters, lanterns, echoes).
// Things the player can shoot (a lantern, chained debtors) are small G.enemies entries with `prop: true`. Burning
// ground and the shrinking edge of an arena are hazards (HZ) that live and die with the fight.
import * as THREE from 'three';
import { G } from './state.js';
import { RUN, enemyHpMul, enemyDmgMul, SKINS, pick, rand, clamp, rollLoot, lootLevel, makeGem, makeLegendaryGem, legendaryTierFor, altarGemCap, gemTopTier } from './data.js';
import { freeAt, moveCircle, lineClear, flowStep } from './dungeon.js';
import { addTelegraph, telegraphCovers, spawnParticles, flashRing, slashArc, FX } from './gfx.js';
import { spawnEnemy, spawnProj, spawnPickup, damagePlayer, interruptAttack, flashStep, barStep, computeStats } from './entities.js';
import { hasRig, loadRig, makeRiggedModel, updateRig } from './rigged.js';
import { squashEnemy, shake } from './juice.js';
import { foeSrc } from './recap.js';
import { showBanner, toast, dmgNum } from './ui.js';
import { sfx, setTrack, currentTrack } from './audio.js';
import { CL, logEvent, foeId } from './combatlog.js';
import { DEV } from './dev.js';
import { PROPS, discMesh, edgeMesh, lineMesh, echoMesh, standIn, emberRing, dispose, drawBar, fetchBossProps } from './uniquefx.js';

// ---------------------------------------------------------------- the switch, loot and shared numbers
export const UNIQUE = {
  released: [2, 4, 6, 8], // depths where every run meets its boss; all out since 2026-12-26 (Chris)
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
    { sexton: [0.85, 1.25], tithe: [1, 1.5], concord: [1, 1.6] }, // Chris won every fight against the last two, also at 1.2 and 1.35 (ADR 0153)
    { sexton: [0.85, 1.45], concord: [1, 1.35] }, // his fights on Judgement, 2026-12-29 (ADR 0151)
  ],
};
export const UNIQUE_DEPTHS = [2, 4, 6, 8];

// hp: life at threat 1 on Normal (times enemyHpMul and the difficulty, like every foe); dmg: its plain hit, the same way.
// Every other number belongs to the boss's own moves. All of them are Lab knobs (tuning.js, group "Uniques").
export const UNIQUES = {
  sexton: { depth: 2, name: 'Old Mattock, the Sexton', epithet: 'Gravedigger of both sides', quote: 'Another one for the garden!', height: 2.5, r: 0.7, look: [0x5a4a34, 0x8a8a94, 0xffb040],
    hp: 2100, dmg: 21.5, speed: 2.7, lanternHp: 0.09, blindFor: 8, blindTaken: 1.35, blindDealt: 1.15, burst: 1.5, tell: 0.8, dead: 2, cap: 6, ring: 6.5 },
  tithe: { depth: 4, name: 'The Tithe-Taker', epithet: 'Everything is owed', quote: 'Everything is owed.', height: 2.6, r: 0.55, look: [0x1c1a20, 0xb8a8b8, 0xffd24a],
    hp: 2400, dmg: 10.2, speed: 3.0, maxTithe: 3, perGem: 0.08, debtorHp: 0.05, back: 14, lunges2: 2, rest2: 2.2, lunge: 1.3, scales: 1.6 },
  concord: { depth: 6, name: 'Sister Concord', epithet: 'The Stitched Saint', quote: 'Heaven and hell. One cloth.', height: 2.7, r: 0.7, look: [0xe8e0d0, 0xd8b0a0, 0xff3a3a],
    hp: 4950, dmg: 26, speed: 2.3, turn: 6, mend: 8, mendTo: 0.5, beam: 1.4, cone: 1.3, seam: 0.8, seamTurn: 0.55 },
  recorder: { depth: 8, name: 'The Recording Angel', epithet: 'It is written', quote: 'It is written. All of it.', height: 3.0, r: 0.8, look: [0xf0ece0, 0xf8f4ee, 0xffe08a],
    hp: 4400, dmg: 30, speed: 2.2, delay: 4, echoShot: 0.6, echoEvery: 0.45, trail: 0.3, trailStep: 1, trailR: 0.62, trailFor: [3.5, 4.5], quill: 0.7, ringDmg: 0.9, ringShots: 20 },
};
export const UNIQUE_IDS = Object.keys(UNIQUES);
export const uniquesFor = (L) => UNIQUE_IDS.filter((id) => UNIQUES[id].depth === L);
export const uniqueLabel = (id) => UNIQUES[id]?.name || id;
export const rigOf = (id) => `unique_${id}`;

// ---------------------------------------------------------------- which one a depth gets
export const bossOf = (L) => UNIQUE_IDS.find((id) => UNIQUES[id].depth === L) || null;
// Which of a difficulty's bosses carry a legendary gem: { on: [depths], last: 0-1, the roll for one more from the fourth one slain (lastPays) }.
// Pure, so a test can roll it.
export function drawLegendaries(rng = Math.random, C = UNIQUE.legendary) {
  const left = [...UNIQUE_DEPTHS], on = [];
  for (let n = rng() < C.two ? 2 : 1; n > 0; n--) on.push(left.splice(Math.floor(rng() * left.length) % left.length, 1)[0]);
  return { on: on.sort((a, b) => a - b), last: rng() };
}
// Does the fourth boss slain drop one more? `found`: legendaries found on this difficulty, that boss's own included.
export const lastPays = (draw, found, C = UNIQUE.legendary) => draw.last < (found <= C.lean ? C.lastLean : C.last);
// The draw happens while a depth is built, when Math.random is the depth's own seeded stream (save.js): it brings
// its own dice, or the depth would come out differently when a reload builds it again without drawing.
const dice = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
// a dev-mode browser can play with depths that are not released yet (F7 panel)
const DRAW_KEY = 'seraphfall.uniques';
const drawFlag = () => { try { return DEV ? localStorage.getItem(DRAW_KEY) : null; } catch (e) { return null; } };
export const uniqueDrawMode = () => ({ 1: 'all', ready: 'ready' })[drawFlag()] || 'off';
// the depths that have a boss in this run
export function uniqueDepths() {
  const m = uniqueDrawMode();
  return UNIQUE_DEPTHS.filter((d) => m === 'all' || UNIQUE.released.includes(d) || (m === 'ready' && UNIQUE.ready.includes(d)));
}
// With a depth: does it have one? Without: do all four? What belongs to the finished set (the elites' lower legendary
// chances, ADR 0090) waits for all four, or players would get too few while only some depths are out.
export const uniqueDrawOn = (L) => (L === undefined ? uniqueDepths().length === UNIQUE_DEPTHS.length : uniqueDepths().includes(L));
// on: true = all four depths, 'ready' = those ready for release, false = as shipped
export function setUniqueDraw(on) { try { if (on) localStorage.setItem(DRAW_KEY, on === 'ready' ? 'ready' : '1'); else localStorage.removeItem(DRAW_KEY); } catch (e) { /* no storage */ } }
// The run keeps what it met: G.run.uniques = { seen: { depth: [id, one per difficulty] }, dead: { 'tier:depth': id },
// loot: [drawLegendaries(), one per difficulty] }. A run from before ADR 0151 may name a boss that is gone: one it had yet to
// slay is the depth's boss now, one it has slain stays slain and counts.
export function uniqueOfDepth(L, tier = RUN.tier) {
  if (!UNIQUE_DEPTHS.includes(L) || !G.run) return null;
  const u = (G.run.uniques ??= { seen: {}, dead: {} });
  return ((u.seen[L] ??= [])[tier] = bossOf(L));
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
// `kept`: the depth comes back as it was built (a save, a visit), so it gets none it did not have: that one would
// count as met without ever standing anywhere.
// A Depth Trial has the depth's boss as a run has it. `want` (the setup's choice): 'none' leaves it out.
export const trialUnique = (want, L) => (want !== 'none' && uniqueDrawOn(L) ? bossOf(L) : null);
export function uniqueToBuild(build, L, kept = false) {
  if (G.trial?.boss) return UNIQUES[G.trial.boss]?.depth === L ? G.trial.boss : null; // the boss test of the Depth Trials (bosstest.js)
  if (G.trial && !G.lab && !kept && !build.uq) return trialUnique(G.trial.uq, L);
  const run = G.run && !G.trial && !G.lab;
  if (run && (uniqueDepths().length || UNIQUES[build.uq])) uniqueLoot(); // from depth 1 on, so every checkpoint already holds it
  if (build.uq) return build.uq === 'none' ? null : UNIQUES[build.uq] ? build.uq : bossOf(L); // a save may name one that is gone
  return run && !kept && uniqueDrawOn(L) ? uniqueOfDepth(L) : null;
}
const deadKey = (L = G.level) => `${RUN.tier}:${L}`;
const slainHere = (id) => { const d = G.run?.uniques?.dead?.[deadKey()]; return !!d && (d === id || !UNIQUES[d]); }; // slain as another one that is gone now: this chamber stays empty
// after the depth's own foes: puts the boss into its chamber, unless this run has slain it here already
export function placeBuiltUnique() {
  const id = G.levelBuild?.uq; if (!UNIQUES[id] || slainHere(id)) return null;
  const e = placeInLair(id); if (!e) return null;
  e.home4run = true;
  setTimeout(() => { if (!e.dead && G.enemies.includes(e)) toast(`Something old waits in ${G.biome.title || "the dark"}`, 'boss'); }, 5200);
  return e;
}
// a resumed run is restored after its depth was built (save.js restoreRun): the one it had slain here goes again
export function dropSlainUnique() { if (G.enemies.some((e) => e.home4run && !e.dead && slainHere(e.unique))) removeUnique(); }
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
// gives up: back home, healing. What the hero had won so far (halves, her phase) stays won, as the life does;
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
  p.slowK = 1;
  if (G.darkGems?.size) { G.darkGems.clear(); if (p.stats) computeStats(); }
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
  m.group.visible = !(e.ghost && e.lift < -1);
  if (m.rig) updateRig(e, dt);
  e.ring.position.y = 0.05 - (e.lift || 0); // stays on the floor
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
// a pool on the ground. kind: fire (Sister Concord), script (the Recording Angel's burning trail)
function pool(e, kind, x, z, r, life, o = {}) {
  const c = { fire: [0xff5a10, 0.45, true], script: [0x6a2206, 0.6, false] }[kind];
  const h = { k: 'pool', kind, e, x, z, r, life, t: 0, tick: 0, dmg: o.dmg ?? 0.4, mesh: discMesh(c[0], r, c[1], c[2], kind === 'script' ? 0xffa020 : c[0]) };
  h.mesh.position.x = x; h.mesh.position.z = z; G.levelGroup.add(h.mesh); HZ.push(h); return h;
}
// a boss's idea, said big the first time it shows in a fight
function idea(e, title, text) { if (e.S.told) return; e.S.told = true; showBanner(title, text); }
// the arena's edge: outside R it burns (Old Mattock's trench)
function setEdge(e, S, R, o) {
  if (S.edge) { dispose(S.edge.mesh); HZ.splice(HZ.indexOf(S.edge), 1); }
  if (!R) { S.edge = null; return; }
  const h = { k: 'edge', e, R, warm: o.warm ?? 1, tick: 0, dmg: o.dmg, what: o.what, x: e.lair.cx, z: e.lair.cz, mesh: edgeMesh(e.lair, R, o.color, o.opacity, o.rim) };
  G.levelGroup.add(h.mesh); HZ.push(h); S.edge = h; return h;
}
export const hazardAt = (h, x, z, pad = 0) => (h.k === 'pool' ? Math.hypot(x - h.x, z - h.z) < h.r + pad : Math.hypot(x - h.x, z - h.z) > h.R - pad); // else: the edge
export function updateUniques(dt) {
  const p = G.player;
  if (!p) return;
  p.slowK = 1;
  if (!activeUnique()) { if (HZ.length) clearHazards(); drawBar(null); return; }
  for (let i = HZ.length - 1; i >= 0; i--) {
    const h = HZ[i]; if (!h) continue; // the hero just fell or the fight ended, and its hazards went with it
    const d = Math.hypot(p.pos.x - h.x, p.pos.z - h.z);
    if (h.k === 'pool') {
      h.t += dt; h.tick -= dt;
      const inside = !p.dead && d < h.r + p.r * 0.4;
      if (h.kind === 'fire' && inside && h.tick <= 0) { h.tick = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, 'Burning ground')); }
      if (h.kind === 'script' && h.t > 0.35 && Math.random() < dt * 5) spawnParticles(h.x + rand(-h.r, h.r) * 0.6, 0.15, h.z + rand(-h.r, h.r) * 0.6, 1, [0xffa030, 0xff5a10], { tex: 'flame', speed: 0.3, up: 1.8, grav: -1.5, life: 0.45, size: 0.3 });
      if (h.kind === 'script' && inside && h.t > 0.35 && p.iframes <= 0 && !(h.e.S.inkT > 0)) { h.e.S.inkT = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, 'Burning script')); } // one clock for the whole trail
      const left = h.life - h.t; h.mesh.scale.setScalar(Math.min(1, h.t * 5, Math.max(0.01, left * 2)));
      if (left <= 0) { dispose(h.mesh); HZ.splice(i, 1); }
    } else if (h.k === 'edge') {
      h.warm -= dt; h.tick -= dt;
      h.mesh.userData.fill.material.opacity += ((h.warm > 0 ? 0.25 + Math.sin(G.time * 14) * 0.12 : 0.62) - h.mesh.userData.fill.material.opacity) * Math.min(1, dt * 8);
      if (h.warm > 0 || p.dead || d < h.R + 0.1) continue;
      p.slowK = Math.min(p.slowK ?? 1, 0.75); if (h.tick <= 0) { h.tick = 0.6; damagePlayer(h.e.dmg * h.dmg, undefined, undefined, foeSrc(h.e, h.what)); }
    }
  }
}

// ---------------------------------------------------------------- moves
const hero = () => G.player;
const aimAt = (e, lead = 0) => { const p = hero(); return ang(p.pos.x - e.pos.x + (e.S.vx || 0) * lead, p.pos.z - e.pos.z + (e.S.vz || 0) * lead); };
const inLair = (e, x, z, m = 1) => ({ x: clamp(x, e.lair.cx - e.lair.w / 2 + m, e.lair.cx + e.lair.w / 2 - m), z: clamp(z, e.lair.cz - e.lair.h / 2 + m, e.lair.cz + e.lair.h / 2 - m) });
const half = (e) => Math.min(e.lair.w, e.lair.h) / 2;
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

// ================================================================ the four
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
      say(e, 'He digs you in'); yield* cast(e, 1.1); setEdge(e, S, Math.min(UNIQUES.sexton.ring, half(e) - 0.6), { dmg: 0.45, what: 'The open trench', color: 0x1a0d06, opacity: 0.2, rim: 0xff6a2a, warm: 1.4 });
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

  // ---------------------------------------------------------------- depth 4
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

};

// ---------------------------------------------------------------- parts of single fights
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

// ---------------------------------------------------------------- the end of one (entities.js killEnemy)
export function onUniqueDeath(e) {
  const U = UNIQUES[e.unique], p = G.player, L = G.level;
  if (e.telegraph) e.telegraph.dead = true;
  endFight(e);
  for (let i = G.projs.length - 1; i >= 0; i--) if (G.projs[i].owner === 'e') G.projs[i].life = 0;
  if (e.S.prevTrack) setTrack(e.S.prevTrack);
  flashRing(e.pos.x, e.pos.z, 7, EMBER, 0.9); spawnParticles(e.pos.x, 1.2, e.pos.z, 70, [EMBER, 0xffffff, 0xffd860], { speed: 7, up: 6, life: 1.2 }); shake?.(0.7); sfx('victory');
  dmgNum(e.pos, 'Slain!', '#ffb07a', true);
  showBanner(`${U.name} is no more`, U.epithet);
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
