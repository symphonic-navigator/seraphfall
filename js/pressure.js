// Pressure on ranged heroes (Chris, 2026-12-19, ADR 0015). A Hunter or Mystic who keeps walking backwards used
// to be untouchable: melee foes never caught up. These moves close the gap, and they only fire when the hero is
// out of reach, so a hero who stands and fights in melee (the Blade) mostly meets them once, on the way in.
//
//   pounce  swarmers (wolves, rats, hounds, cherubs): crouch, then leap onto the hero and bite on landing
//   rush    warriors: a short war cry, then a sprint at twice their speed until they reach the hero
//   leap    brutes: a long wind-up, then a jump that comes down as their slam where the hero stood
//   volley  casters: every second cast is a fan of bolts (the middle one aims at the hero)
//
// A foe only uses its move once it has chased the hero for `PATIENCE` seconds without getting into reach. A hero
// who walks up and fights (the Blade) resets that clock all the time; one who keeps backing off fills it.
//
// Every move is telegraphed: a red ring marks where a pounce or leap lands, the rush starts with a cry and a red
// flash. A dodge roll out of the ring or a wall between you and the foe beats them. Threat gates the heavier moves,
// so depth 1 only meets the pounce.
import { G } from './state.js';
import { rand, threat } from './data.js';
import { lineClear, freeAt, moveCircle } from './dungeon.js';
import { addTelegraph, flashRing, spawnParticles } from './gfx.js';
import { sfx } from './audio.js';
import { foeSrc } from './recap.js';

// ---------------------------------------------------------------- tuning
// min/max: distance to the hero at which the move may start. tell: seconds of warning. air: seconds in flight.
// cd: seconds between uses (rolled in the range). dmg: share of the foe's own hit. hitR: landing radius.
// minThreat: threat (see data.js `threat`) from which the move appears.
export const PATIENCE = 1.2;
export const PRESSURE = {
  pounce: { type: 'swarmer', min: 3.4, max: 8, tell: 0.45, air: 0.4, height: 1.1, dmg: 1, hitR: 1.2, short: 0.7, cd: [4.5, 6.5], minThreat: 0 },
  rush: { type: 'warrior', min: 5, max: 12, tell: 0.4, time: 1.8, speed: 2.1, cd: [6, 8.5], minThreat: 3 },
  leap: { type: 'brute', min: 5, max: 10, tell: 0.8, air: 0.6, height: 2.4, dmg: 1, cd: [9, 12], minThreat: 5 },
  volley: { type: 'caster', every: 2, shots: 3, spread: 0.24, dmg: 0.6, minThreat: 3 },
};
const BY_TYPE = Object.fromEntries(Object.entries(PRESSURE).map(([k, v]) => [v.type, k]));
// the move a foe type has on depth L (null: none)
export function pressureMove(type, L = G.level) {
  const k = BY_TYPE[type];
  return k && threat(L) >= PRESSURE[k].minThreat ? k : null;
}
export const ATTACK_NAMES = { pounce: 'Pounce', rush: 'Rush', leap: 'Leaping Slam', volley: 'Volley' };

// ---------------------------------------------------------------- starting a move
// Called from the AI before its usual chase. Returns true if the foe started a move this frame.
export function tryPressure(e, d, toP, dt) {
  if (e.isBoss || e.state !== 'chase' || e.named && e.affixes?.includes('blinking')) return false;
  const k = pressureMove(e.type);
  if (!k || k === 'volley') return false;
  const P = PRESSURE[k];
  e.gapCd = (e.gapCd ?? rand(0.8, 2.5)) - dt;
  // the hero keeps out of reach: patience runs out (a hero in reach resets it)
  e.chaseT = d > e.def.range * 1.6 ? (e.chaseT || 0) + dt : 0;
  if (e.gapCd > 0 || e.chaseT < PATIENCE || d < P.min || d > P.max) return false;
  const p = G.player;
  if (!lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z)) return false;
  e.gapCd = rand(P.cd[0], P.cd[1]);
  e.face = toP;
  if (k === 'rush') {
    e.gap = { k, phase: 'tell', t: P.tell };
    flashRing(e.pos.x, e.pos.z, 1.1, 0xff4a2a, 0.35);
    sfx('enemyShoot');
    return true;
  }
  // pounce / leap: pick the landing spot now and mark it
  const ux = (p.pos.x - e.pos.x) / d, uz = (p.pos.z - e.pos.z) / d;
  const reach = k === 'pounce' ? d - P.short : d; // a pounce lands just short of the hero and bites forward
  const tx = e.pos.x + ux * reach, tz = e.pos.z + uz * reach;
  if (!freeAt(tx, tz, Math.min(e.r, 0.42))) return false;
  const r = k === 'leap' ? e.def.aoe : P.hitR;
  const cx = k === 'pounce' ? p.pos.x : tx, cz = k === 'pounce' ? p.pos.z : tz;
  e.gap = { k, phase: 'tell', t: P.tell, x0: e.pos.x, z0: e.pos.z, tx, tz, cx, cz, r };
  e.gap.mark = addTelegraph({ shape: 'circle', x: cx, z: cz, r, dur: P.tell + P.air });
  e.windupLen = P.tell + P.air; // the rig's attack clip lands its blow on touchdown (rigged.js)
  e.state = 'windup'; e.t = 99;
  return true;
}

// ---------------------------------------------------------------- running a move
// Runs instead of the AI while `e.gap` is set. `hurt` is entities.js' damagePlayer (no import cycle).
export function updatePressure(e, dt, hurt) {
  const g = e.gap, P = PRESSURE[g.k], p = G.player, m = e.model;
  // a Shield Charge or trap during the wind-up stops the move
  if (e.snareT > 0 && g.phase !== 'air') return endPressure(e, false);
  g.t -= dt;
  if (g.k === 'rush') {
    if (g.phase === 'tell') {
      m.body.position.y = Math.max(0, Math.sin((P.tell - g.t) * 18)) * 0.18;
      if (g.t <= 0) { g.phase = 'run'; g.t = P.time; }
      return;
    }
    const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
    if (g.t <= 0 || d <= e.def.range * 0.9) return endPressure(e, true);
    const sp = e.speed * P.speed;
    moveCircle(e, dx / d * sp * dt, dz / d * sp * dt);
    e.face = Math.atan2(dx, dz);
    if (Math.random() < 0.5) spawnParticles(e.pos.x, 0.15, e.pos.z, 1, [0x8a7a68, 0x5a4a3a], { speed: 1, up: 0.6, life: 0.35 });
    return;
  }
  if (g.phase === 'tell') {
    // crouch and tremble
    if (!m.rig) { m.body.rotation.x = -0.3; m.body.position.y = Math.sin(g.t * 60) * 0.03; }
    if (g.t <= 0) { g.phase = 'air'; g.t = P.air; sfx(g.k === 'leap' ? 'dodge' : 'swing3'); }
    return;
  }
  // in the air: straight line on the ground, a parabola above it
  const k = 1 - Math.max(0, g.t) / P.air;
  e.pos.x = g.x0 + (g.tx - g.x0) * k; e.pos.z = g.z0 + (g.tz - g.z0) * k;
  e.lift = Math.sin(Math.PI * k) * P.height;
  if (!m.rig) m.body.rotation.x = -0.6 + k * 1.1;
  if (g.t > 0) return;
  // touchdown
  e.lift = 0;
  const hit = Math.hypot(p.pos.x - g.cx, p.pos.z - g.cz) <= g.r + p.r * 0.5;
  if (g.k === 'leap') {
    flashRing(g.cx, g.cz, g.r * 1.1, 0xffaa60, 0.4);
    spawnParticles(g.cx, 0.1, g.cz, 30, [0x8a6a50, 0xd0b090, 0xff9a40], { speed: 5.5, up: 3.5, life: 0.6 });
    G.shake = Math.max(G.shake, 0.5); sfx('slam');
  } else {
    spawnParticles(g.tx, 0.1, g.tz, 10, [0x8a7a68, 0x5a4a3a], { speed: 2.5, up: 1.5, life: 0.4 });
    sfx('hit');
  }
  if (hit && !p.dead) hurt(e.dmg * P.dmg, e.pos.x, e.pos.z, foeSrc(e, ATTACK_NAMES[g.k]));
  endPressure(e, true);
}

export function endPressure(e, landed) {
  const g = e.gap;
  if (g?.mark) g.mark.dead = true;
  e.gap = null; e.lift = 0; e.windupLen = null; e.chaseT = 0;
  if (e.model?.body) { e.model.body.rotation.x = 0; e.model.body.position.y = 0; }
  // a short breather after landing, then the usual fight; the foe's own attack is not ready at once
  e.state = landed ? 'recover' : 'chase'; e.t = 0.4;
  e.cd = Math.max(e.cd, landed ? 0.5 : 0);
}

// ---------------------------------------------------------------- volley
// How many bolts a caster's cast fires (1 or PRESSURE.volley.shots) and the damage share of each.
export function volleyFor(e) {
  if (pressureMove(e.type) !== 'volley') return null;
  e.casts = (e.casts || 0) + 1;
  const V = PRESSURE.volley;
  return e.casts % V.every === 0 ? V : null;
}
