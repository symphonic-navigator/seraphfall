// Mimics (Chris, 2026-12-23, ADR 0096): from depth 2 on, one chest in ten is a monster. It looks exactly like the
// biome's chest (it IS that model, with teeth, a tongue, eyes and clawed feet tucked inside), but now and then the
// lid lifts a crack and something glows in there. Touch it and it wakes with a bite; strike it first and it is the
// one caught out: stunned, mouth agape. It fights about as hard as a named elite and drops what the chest held.
//
//   bite    a red cone in front of it, the lid slams shut
//   tongue  a red lane: the tongue lashes out and drags the hero into biting range; a miss leaves it hanging out
//   leap    a red circle: it jumps and lands on it
//   spit    a red cone: a fan of cursed coins
//
// The moves run through pressure.js' machinery (e.gap), like an elite's opener, so rolls, traps, stuns, broken
// wind-ups and Hunter Fury work on them as on every other red attack. A disguised mimic is an entry in G.chests
// (c.mimic) and is saved with the chests (save.js); awake it is also an enemy (c.foe). A save made mid-fight puts it
// back into its disguise, as wounded as it was.
import * as THREE from 'three';
import { G } from './state.js';
import { rand } from './data.js';
import { freeAt, lineClear, moveCircle } from './dungeon.js';
import { GEO, part, toonC, basicC, spawnParticles, addTelegraph, flashRing } from './gfx.js';
import { getModel } from './assets.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';
import { foeSrc } from './recap.js';
import { endPressure } from './pressure.js';
import { CL, logEvent, foeId } from './combatlog.js';
import { ELITES } from './elites.js';
import { hasMod } from './modifiers.js';
import { spawnEnemy, spawnProj, moveToward } from './entities.js';

// ---------------------------------------------------------------- tuning
// Life, damage and XP are a named elite's (ELITES.hpMul / dmgMul / xpMul on the depth's warrior); instead of affixes
// it has its own moves. dmg: share of its hit. tell: seconds of warning. min/max: distance to the hero.
export const MIMIC = {
  chance: 0.1,       // share of the chests
  nasty: 0.4,        // the same under the Nasty Surprise omen (modifiers.js), whose text only hints at it
  minLevel: 2,       // first depth with mimics
  touch: 1.25,       // walking this close wakes it (a chest's opening distance)
  scale: 1.2, r: 0.62, speed: 1.15, // speed: x the warrior's
  peek: { every: [3.5, 7], t: 0.9, range: 12 }, // the tell: how often the lid lifts, for how long, hero within
  caught: 1.5,       // seconds of stun when the hero strikes first
  wake: { tell: 0.65, r: 2.1, dmg: 1 },
  bite: { range: 1.9, tell: 0.55, r: 2.4, half: 0.75, dmg: 1.1 },
  tongue: { min: 3, max: 8.5, tell: 0.75, width: 0.9, out: 0.16, pull: 0.32, to: 1.5, dmg: 0.6, cd: [4.5, 6.5], miss: 1.2 },
  leap: { min: 3.5, max: 9, tell: 0.55, air: 0.5, height: 2.2, r: 1.9, dmg: 1, cd: [7, 10] },
  spit: { min: 3, max: 11, tell: 0.6, shots: 5, spread: 0.2, speed: 7.5, dmg: 0.45, cd: [6, 9] },
  pause: [0.8, 1.3], // seconds between two moves
};

// Is the next chest a mimic?
export const rollMimic = () => !G.lab && !G.map?.isTown && G.level >= MIMIC.minLevel && Math.random() < (hasMod('nasty') ? MIMIC.nasty : MIMIC.chance);

const LOOK = {
  cellar: { flesh: 0x8e2440, tongue: 0xd0486a, tooth: 0xf0e4c4, limb: 0x4a3428, eye: 0xffd23a },
  hell: { flesh: 0x7a1a10, tongue: 0xe05a2a, tooth: 0xe8d0b0, limb: 0x3a201c, eye: 0xff6a1a },
  heaven: { flesh: 0x6a2a7a, tongue: 0xc070d8, tooth: 0xfff4e0, limb: 0x8a7a98, eye: 0xc060ff },
};
const PI2 = Math.PI * 2;
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }; // no loop: ends for any number (ADR 0100)

// ---------------------------------------------------------------- model
// All three generated chests share one frame (metres at size 1.2): front +X, hinge at x -0.38, rim at y 0.585, the
// rim reaching x 0.43 and z +-0.56. The enemy frame looks along +Z, so the chest is turned inside `body`.
const RIM = 0.585, HINGE = -0.38;
export function makeMimicModel(biome) {
  const chest = getModel(`chest_${biome}`, 1.2), lid = chest?.getObjectByName('lid');
  if (!lid) return null;
  const L = LOOK[biome] || LOOK.cellar;
  const group = new THREE.Group(), body = new THREE.Group(), turn = new THREE.Group();
  group.add(body); body.add(turn); turn.rotation.y = -Math.PI / 2; turn.add(chest);
  const flesh = toonC(L.flesh), tooth = toonC(L.tooth), tMat = toonC(L.tongue), limb = toonC(L.limb);
  // parts of the lower jaw sit in the chest's frame, the upper ones hang on the lid (its own frame is scaled by 1.2)
  const low = new THREE.Group(), up = new THREE.Group();
  turn.add(low); up.scale.setScalar(1 / 1.2); lid.add(up);
  const fang = (g, x, y, z, h, w, down) => { const m = part(GEO.cone, tooth, w, h, w, x, y + (down ? -h : h) / 2, z); if (down) m.rotation.x = Math.PI; m.rotation.z = rand(-0.1, 0.1); g.add(m); };
  for (let i = 0; i < 8; i++) { // front rows, the corner fangs longest; the upper row bites between the lower one
    const z = -0.47 + i * 0.134, big = i === 1 || i === 6;
    fang(low, 0.37, RIM - 0.04, z, big ? 0.3 : 0.17 + (i % 2) * 0.04, big ? 0.06 : 0.048, false);
    if (i < 7) fang(up, 0.76, 0.03, z + 0.067, i === 0 || i === 6 ? 0.32 : 0.16 + (i % 2) * 0.05, i === 0 || i === 6 ? 0.062 : 0.048, true);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    fang(low, 0.24 - i * 0.14, RIM - 0.04, s * 0.5, 0.17 - i * 0.02, 0.045, false);
    fang(up, 0.56 - i * 0.14, 0.03, s * 0.5, 0.16 - i * 0.02, 0.045, true);
  }
  low.add(part(GEO.sphere, flesh, 0.34, 0.14, 0.48, -0.02, RIM - 0.13, 0, false)); // the maw
  up.add(part(GEO.sphere, flesh, 0.32, 0.09, 0.47, 0.37, 0.06, 0, false));
  // eyes on the roof of the mouth: they look out when the lid stands open
  const eyes = [];
  for (const [z, r] of [[-0.23, 0.12], [0.2, 0.14], [0.0, 0.075]]) {
    const e = new THREE.Group(); e.position.set(z ? 0.42 : 0.62, 0.0, z);
    e.add(part(GEO.sphere, basicC(L.eye), r, r * 0.75, r));
    const slit = new THREE.Mesh(GEO.sphereLo, basicC(0x140408)); slit.scale.set(r * 0.72, r * 0.3, r * 0.22); slit.position.y = -r * 0.58; e.add(slit);
    up.add(e); eyes.push(e);
  }
  // the glow behind the crack of a lifted lid (the tell)
  const peek = new THREE.Group();
  for (const z of [-0.17, 0.17]) { const m = new THREE.Mesh(GEO.sphere, basicC(L.eye)); m.scale.set(0.05, 0.035, 0.075); m.position.set(0.42, RIM + 0.055, z); peek.add(m); }
  const haze = new THREE.Mesh(GEO.sphere, basicC(L.eye, 0.3, true)); haze.scale.set(0.12, 0.07, 0.42); haze.position.set(0.38, RIM + 0.05, 0); peek.add(haze);
  turn.add(peek);
  // tongue: a flat strip that stretches along +X, with a fat tip
  const tongue = new THREE.Group(), strip = part(GEO.sphere, tMat, 0.5, 0.05, 0.13, 0.5, 0, 0), tip = part(GEO.sphere, tMat, 0.14, 0.07, 0.16);
  tongue.position.set(0.05, RIM + 0.02, 0); tongue.add(strip, tip); turn.add(tongue);
  // four clawed feet under the corners
  const legs = [];
  for (const x of [-0.28, 0.3]) for (const z of [-0.42, 0.42]) {
    const g = new THREE.Group(); g.position.set(x, 0.1, z);
    g.add(part(GEO.cyl, limb, 0.09, 0.3, 0.09, 0, -0.12, 0), part(GEO.sphereLo, limb, 0.15, 0.08, 0.13, 0.05, -0.27, 0));
    for (const c of [-0.08, 0, 0.08]) { const k = part(GEO.cone, tooth, 0.03, 0.13, 0.03, 0.2, -0.28, c, false); k.rotation.z = -Math.PI / 2; g.add(k); }
    turn.add(g); legs.push(g);
  }
  const m = { group, body, mimic: { lid, low, up, peek, tongue, strip, tip, legs, eyes, open: 0, want: 0, len: 0, grow: 0 } };
  setPeek(m, 0); disguise(m);
  return m;
}
function disguise(m) { const q = m.mimic; q.low.visible = q.up.visible = q.tongue.visible = false; for (const l of q.legs) l.visible = false; q.lid.rotation.z = 0; }
function setPeek(m, k) { m.mimic.peek.visible = k > 0.02; m.mimic.lid.rotation.z = 0.17 * k; }

// ---------------------------------------------------------------- disguised (called from updateChests)
// Returns true in the frame it wakes: from then on updateEnemies() runs it.
export function stepDisguise(c, dt) {
  const p = G.player, d = Math.hypot(p.pos.x - c.x, p.pos.z - c.z), P = MIMIC.peek;
  c.g.position.x = c.x;
  if (c.peekT > 0) {
    c.peekT -= dt;
    const k = Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - c.peekT / P.t)));
    setPeek(c.model, Math.min(1, k * 1.6));
  } else {
    c.nextPeek = (c.nextPeek ?? rand(1.5, 3)) - dt;
    if (c.nextPeek <= 0 && d < P.range) { c.nextPeek = rand(P.every[0], P.every[1]); c.peekT = P.t; if (d < 8) sfx('mimicPeek'); }
  }
  if (p.dead || c.t < 0.6) return false;
  if (d < MIMIC.touch) { wake(c, false); return true; }
  if (c.t > 1.2 && struck(c, d)) { wake(c, true); return true; }
  return false;
}
// did the hero strike the "chest"? A shot flying into it, or a swing with it in reach
function struck(c, d) {
  const p = G.player;
  if (p.atkT > 0 && p.path === 'sword' && d < 2.1 && Math.abs(angDiff(Math.atan2(c.x - p.pos.x, c.z - p.pos.z), p.face)) < 1) return true;
  return G.projs.some((q) => q.owner === 'p' && q.mesh && Math.hypot(q.mesh.position.x - c.x, q.mesh.position.z - c.z) < 0.75);
}

export function wake(c, caught) {
  const p = G.player, m = c.model, q = m.mimic, M = MIMIC;
  setPeek(m, 0);
  q.low.visible = q.up.visible = q.tongue.visible = true; for (const l of q.legs) l.visible = true;
  const e = spawnEnemy('warrior', c.x, c.z, null, G.biome.id, G.level, false, m);
  e.name = 'Mimic'; e.mimic = c; e.elite = true; e.barColor = 0xc070ff;
  e.hp = e.maxHp = Math.round(e.hp * ELITES.hpMul); e.dmg *= ELITES.dmgMul; e.xpMul = ELITES.xpMul; e.speed *= M.speed;
  e.scale = M.scale; e.r = M.r; m.group.scale.setScalar(M.scale); q.grow = 1 / M.scale;
  if (c.hpK > 0) e.hp = Math.max(1, Math.round(e.maxHp * c.hpK));
  e.face = c.g.rotation.y; e.active = true; e.alertT = 0; e.cd = 0.6;
  e.tongueCd = rand(1, 2.5); e.leapCd = rand(3, 6); e.spitCd = rand(2, 5);
  e.mind = mind; e.anim = animate; e.onDeath = died;
  c.foe = e;
  q.want = 1.25; q.open = 0.4;
  spawnParticles(c.x, 0.7, c.z, 22, [0xffd860, 0x8a5a30, 0x5a3a20], { speed: 4.5, up: 4, life: 0.6, size: 0.12 });
  flashRing(c.x, c.z, 1.8, 0xff3a2a, 0.35);
  G.shake = Math.max(G.shake || 0, 0.35);
  sfx('mimicWake');
  toast(caught ? 'Caught out! That chest was a mimic' : 'That is no chest. A mimic!', caught ? 'gold' : 'warn');
  if (CL.on) { if (CL.onNewFoe) CL.onNewFoe(e); logEvent({ k: 'event', id: foeId(e), what: caught ? 'Mimic caught out' : 'Mimic wakes' }); }
  if (caught) { e.snareT = M.caught; q.want = 0.9; return e; }
  e.face = Math.atan2(p.pos.x - c.x, p.pos.z - c.z);
  begin(e, 'Ambush', M.wake.tell, { shape: 'circle', x: c.x, z: c.z, r: M.wake.r }, (e, hurt) => {
    chomp(e);
    if (hits(e, M.wake.r)) hurt(e.dmg * M.wake.dmg, e.pos.x, e.pos.z, foeSrc(e, 'Ambush'));
    finish(e, 0.4);
  });
  return e;
}

function died(e) {
  const i = G.chests.indexOf(e.mimic); if (i >= 0) G.chests.splice(i, 1);
  spawnParticles(e.pos.x, 0.8, e.pos.z, 30, [0xffd860, 0xfff2b0, 0x8a5a30], { speed: 5, up: 6, life: 0.9, size: 0.1 });
  sfx('woodBreak'); sfx('chest');
  toast('The mimic spills its treasure', 'gold');
}

// ---------------------------------------------------------------- the fight
const hits = (e, r) => { const p = G.player; return !p.dead && Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) <= r + p.r * 0.5; };
const pick2 = ([a, b]) => rand(a, b);

// a move: a red mark for `tell` seconds, then land(e, hurt). `after` phases replace e.gap.step
function begin(e, what, tell, mark, land) {
  e.gap = { k: 'mimic', what, phase: 'tell', t: tell, len: tell, mark: addTelegraph({ ...mark, dur: tell }), run: runMove, land };
  e.telegraph = e.gap.mark; e.windupLen = tell; e.state = 'windup'; e.t = 99;
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what, dist: Math.round(Math.hypot(G.player.pos.x - e.pos.x, G.player.pos.z - e.pos.z) * 100) / 100 });
}
function finish(e, rest) { e.telegraph = null; endPressure(e, true); e.t = rest; e.cd = pick2(MIMIC.pause); e.model.mimic.want = 0.35; }
function runMove(e, dt, hurt) {
  const g = e.gap;
  if (g.phase === 'tell') {
    if (e.state !== 'windup') { e.model.mimic.want = 0.35; return endPressure(e, false); } // a hit broke the wind-up
    e.model.mimic.want = 1.3;
    if (g.t > 0) return;
    e.telegraph = null; g.phase = 'land';
    return g.land(e, hurt);
  }
  return g.step(e, dt, hurt);
}
function chomp(e) { const q = e.model.mimic; q.want = 0; q.open = Math.min(q.open, 0.25); sfx('mimicBite'); G.shake = Math.max(G.shake || 0, 0.15); }

function mind(e, dt) {
  const p = G.player, M = MIMIC, q = e.model.mimic;
  const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz), toP = Math.atan2(dx, dz);
  e.lift = 0;
  if (e.state === 'recover') { e.t -= dt; if (e.t <= 0) e.state = 'chase'; return true; }
  e.tongueCd -= dt; e.leapCd -= dt; e.spitCd -= dt;
  if (e.cd <= 0) {
    if (d <= M.bite.range) { bite(e, toP); return true; }
    if (d > 2.5 && lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z)) {
      const can = (m, cd) => cd <= 0 && d >= m.min && d <= m.max;
      if (can(M.tongue, e.tongueCd)) { tongue(e, toP, d); return true; }
      if (can(M.leap, e.leapCd) && freeAt(p.pos.x, p.pos.z, 0.42)) { leap(e, toP); return true; }
      if (can(M.spit, e.spitCd)) { spit(e, toP); return true; }
    }
  }
  // it hops: ground is only covered in the air, the lid claps on every landing
  if (d > M.bite.range * 0.85) {
    e.hopT = (e.hopT || 0) + dt / 0.42;
    const k = e.hopT % 1, air = k < 0.7;
    if (air) { e.lift = Math.sin(Math.PI * k / 0.7) * 0.38; moveToward(e, p.pos.x, p.pos.z, e.speed / 0.7, dt); q.want = 0.75; }
    else { if (q.want > 0.3) spawnParticles(e.pos.x, 0.1, e.pos.z, 3, [0x8a7a68, 0x5a4a3a], { speed: 1.6, up: 0.8, life: 0.3 }); q.want = 0.12; }
  } else { e.face += angDiff(toP, e.face) * Math.min(1, dt * 8); q.want = 0.4 + Math.sin(e.bob * 9) * 0.15; }
  return true;
}

function bite(e, a) {
  const B = MIMIC.bite; e.face = a;
  begin(e, 'Bite', B.tell, { shape: 'cone', x: e.pos.x, z: e.pos.z, r: B.r, half: B.half, angle: a }, (e, hurt) => {
    chomp(e);
    const p = G.player, to = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z), d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    if (hits(e, B.r) && (d < 0.9 || Math.abs(angDiff(to, a)) <= B.half + 0.12)) hurt(e.dmg * B.dmg, e.pos.x, e.pos.z, foeSrc(e, 'Bite'));
    finish(e, 0.45);
  });
}

function tongue(e, a, d) {
  const T = MIMIC.tongue, len = Math.min(T.max + 0.5, d + 1.5), q = e.model.mimic;
  e.face = a; e.tongueCd = pick2(T.cd);
  begin(e, 'Tongue lash', T.tell, { shape: 'line', x: e.pos.x, z: e.pos.z, angle: a, len, width: T.width }, (e) => {
    sfx('mimicTongue');
    e.gap.t = T.out;
    e.gap.step = (e, dt, hurt) => {
      const g = e.gap, p = G.player, rx = p.pos.x - e.pos.x, rz = p.pos.z - e.pos.z;
      const along = rx * Math.sin(a) + rz * Math.cos(a), side = Math.abs(rx * Math.cos(a) - rz * Math.sin(a));
      if (g.phase === 'land') { // shooting out
        const reach = len * Math.min(1, 1 - g.t / T.out);
        q.len = reach;
        if (!p.dead && along > 0 && along <= reach + p.r && side <= T.width / 2 + p.r * 0.7) {
          const caught = hurt(e.dmg * T.dmg, undefined, undefined, foeSrc(e, 'Tongue lash'), { at: { x: e.pos.x, z: e.pos.z } });
          if (caught && !p.dead && !p.blocking) { g.phase = 'pull'; g.t = T.pull; g.from = Math.hypot(rx, rz); return; }
          return finishTongue(e, 0.5);
        }
        if (g.t <= -0.05) return finishTongue(e, T.miss); // a miss: it has to reel the thing back in
        return;
      }
      // reeling the hero in; a roll tears free
      const D = Math.hypot(rx, rz); q.len = D;
      if (p.dead || p.dodgeT > 0 || p.chargeT > 0) return finishTongue(e, 0.8);
      const sp = Math.max(0, g.from - T.to) / T.pull;
      if (D > T.to) { p.kbx = p.kbz = 0; moveCircle(p, -rx / D * Math.min(sp * dt, D - T.to), -rz / D * Math.min(sp * dt, D - T.to)); }
      if (g.t <= 0 || D <= T.to + 0.05) { finishTongue(e, 0.05); e.cd = 0.1; } // now it bites
    };
  });
}
function finishTongue(e, rest) { finish(e, rest); e.model.mimic.want = 0.7; }

function leap(e, a) {
  const J = MIMIC.leap, p = G.player, tx = p.pos.x, tz = p.pos.z, x0 = e.pos.x, z0 = e.pos.z;
  e.face = a; e.leapCd = pick2(J.cd);
  begin(e, 'Pouncing slam', J.tell + J.air, { shape: 'circle', x: tx, z: tz, r: J.r }, () => {});
  // the mark burns on until it lands, so the flight is part of the warning
  const g = e.gap; g.t = J.tell;
  g.land = (e) => { g.phase = 'air'; g.t = J.air; sfx('dodge'); };
  g.step = (e, dt, hurt) => {
    const k = 1 - Math.max(0, g.t) / J.air;
    e.pos.x = x0 + (tx - x0) * k; e.pos.z = z0 + (tz - z0) * k; e.lift = Math.sin(Math.PI * k) * J.height;
    if (g.t > 0) return;
    e.lift = 0; chomp(e); sfx('slam');
    flashRing(tx, tz, J.r * 1.1, 0xffaa60, 0.4);
    spawnParticles(tx, 0.1, tz, 26, [0x8a6a50, 0xd0b090, 0xffd860], { speed: 5, up: 3, life: 0.6 });
    G.shake = Math.max(G.shake || 0, 0.4);
    if (hits(e, J.r)) hurt(e.dmg * J.dmg, e.pos.x, e.pos.z, foeSrc(e, 'Pouncing slam'));
    finish(e, 0.7);
  };
}

function spit(e, a) {
  const S = MIMIC.spit, n = S.shots; e.face = a; e.spitCd = pick2(S.cd);
  begin(e, 'Cursed coins', S.tell, { shape: 'cone', x: e.pos.x, z: e.pos.z, r: 6, half: S.spread * (n - 1) / 2 + 0.1, angle: a }, (e) => {
    const by = foeSrc(e, 'Cursed coins');
    for (let i = 0; i < n; i++) {
      const ai = a + (i - (n - 1) / 2) * S.spread;
      spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(ai) * 0.6, z: e.pos.z + Math.cos(ai) * 0.6, a: ai, speed: S.speed, dmg: e.dmg * S.dmg, life: 2.4, r: 0.22, color: 0xffb020, core: 0xfff0a0, by });
    }
    spawnParticles(e.pos.x + Math.sin(a) * 0.6, 0.9, e.pos.z + Math.cos(a) * 0.6, 10, [0xffd860, 0xfff2b0], { speed: 4, up: 2, life: 0.4, size: 0.08 });
    sfx('enemyShoot'); finish(e, 0.5);
  });
}

// ---------------------------------------------------------------- pose, every frame while awake (updateEnemies)
export function animate(e, dt) {
  const q = e.model.mimic, b = e.model.body, stun = e.snareT > 0, g = e.gap, tell = g?.phase === 'tell';
  if (stun) q.want = 0.9 + Math.sin(e.bob * 14) * 0.12;
  q.open += (q.want - q.open) * Math.min(1, dt * (q.want < q.open ? 26 : 13));
  q.lid.rotation.z = Math.max(0, q.open + (tell ? Math.sin(g.t * 55) * 0.05 : 0));
  q.grow = Math.min(1, q.grow + dt * 1.2); b.scale.setScalar(q.grow);
  // feet: it stands up on them, they paddle while it hops
  const up = 0.3 * Math.min(1, (q.grow - 1 / MIMIC.scale) / (1 - 1 / MIMIC.scale));
  b.position.y = up * (tell ? 0.55 : 1); // it crouches before it strikes
  b.rotation.x = tell ? -0.16 : e.lift > 0.02 ? 0.12 : 0;
  b.rotation.z = stun ? Math.sin(e.bob * 16) * 0.07 : 0;
  q.legs.forEach((l, i) => { l.rotation.z = e.lift > 0.02 ? 0.5 * (i < 2 ? -1 : 1) : 0; l.scale.y = tell ? 0.6 : 1; });
  // the tongue: lolling out of the mouth, or stretched along the lane
  const lash = g && !tell && g.what === 'Tongue lash';
  if (!lash) q.len += ((q.open > 0.3 ? 0.75 : 0) - q.len) * Math.min(1, dt * 7);
  const L = Math.max(0.05, lash ? q.len / MIMIC.scale : q.len);
  q.tongue.visible = L > 0.2;
  q.strip.scale.x = L / 2; q.strip.position.x = L / 2; q.tip.position.x = L;
  q.tongue.rotation.z = lash ? -0.02 : -0.28 + Math.sin(e.bob * 5) * 0.08;
  q.tongue.rotation.y = lash ? 0 : Math.sin(e.bob * 3.3) * 0.22;
  if (Math.random() < dt * 4 && q.open > 0.3) spawnParticles(e.pos.x + Math.sin(e.face) * 0.6, 0.8, e.pos.z + Math.cos(e.face) * 0.6, 1, 0xb8e08a, { tex: 'drop', speed: 0.3, up: 0, life: 0.5, size: 0.06 });
}
