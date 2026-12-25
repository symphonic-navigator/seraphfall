// The Hunter's snare trap (Y / L): set at your feet, it arms after a moment and snaps shut on the first
// enemy that steps in, holding it in place (no moving, no attacking) for a while. Named elites, keybearers
// and crowned guardians break free sooner so they stay dangerous (Chris, 2026-12-19); the Archon ignores it.
// ADR 0036: the snap drags ordinary small foes around it into the jaws (a small vortex, so Multishot mows the
// knot), and set next to a foe that winds up a red attack the trap is flung under it and bites at once,
// breaking the attack; a tough foe caught that way is held much longer.
// ADR 0045: an elite held by the trap is exposed and takes TRAP.eliteBonus more damage from every hit
// (e.exposedT, read in damageEnemy); the jaws glow and pulse while it lasts. Small foes get no bonus.
import * as THREE from 'three';
import { G } from './state.js';
import { TRAP } from './data.js';
import { GEO, part, toonC, basicC, spawnParticles, flashRing } from './gfx.js';
import { sfx } from './audio.js';
import { getModel } from './assets.js';
import { moveCircle, gateBetween } from './dungeon.js';
import { dmgNum } from './ui.js';
import { shake } from './juice.js';


const tough = (e) => !!(e.unique || e.named || e.elite || e.keybearer || e.guardian);
const airborne = (e) => e.glide?.phase === 'dash' || e.gap?.phase === 'air';
// winding up a red attack, or telling / running a pounce, rush or leap
const threatening = (e) => e.state === 'windup' || e.gap?.phase === 'tell' || e.gap?.phase === 'run';
const pullable = (e) => !e.dead && !e.isBoss && !e.prop && !tough(e) && !airborne(e) && (e.r || 0.5) <= TRAP.pull.maxR;

// The generated bear trap (prop_trap, ADR 0127) is one mesh: cut once into its bed and its two jaws, so that they can
// snap. In the model's frame (largest side 1) the jaws swing about z; a face belongs to a jaw when it lies on the outer
// ring or its teeth. Turned here so that the hinge is x, as the jaw groups below expect.
const TRAP_SIZE = 1.25, HINGE = 0.05;
let cut = null;
function trapParts() {
  if (cut) return cut;
  const m = getModel('prop_trap', 1); if (!m) return null;
  m.updateMatrixWorld(true);
  const parts = [[], [], []], v = [0, 1, 2].map(() => new THREE.Vector3()), turn = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  m.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld), P = g.attributes.position, idx = [[], [], []];
    for (let i = 0; i < P.count; i += 3) {
      v.forEach((p, k) => p.fromBufferAttribute(P, i + k));
      const x = (v[0].x + v[1].x + v[2].x) / 3, z = (v[0].z + v[1].z + v[2].z) / 3;
      const jaw = Math.hypot(x, z) > 0.215 && Math.abs(x) > 0.055 && Math.abs(z) < 0.31;
      idx[jaw ? (x > 0 ? 1 : 2) : 0].push(i, i + 1, i + 2);
    }
    g.applyMatrix4(turn); // the model's +x is now -z
    idx.forEach((ix, k) => {
      const pg = g.clone(); pg.setIndex(ix); if (k) pg.translate(0, -HINGE, 0);
      const mesh = new THREE.Mesh(pg, o.material); mesh.castShadow = !o.userData.hull; parts[k].push(mesh);
    });
  });
  return (cut = parts);
}
function makeTrapMesh() {
  const g = new THREE.Group(), jaws = [], parts = trapParts();
  if (parts) {
    const body = new THREE.Group(); body.scale.setScalar(TRAP_SIZE); g.add(body);
    parts.forEach((list, k) => {
      const p = new THREE.Group(); for (const m of list) p.add(m.clone());
      if (k) { p.position.y = HINGE; jaws.push(p); }
      body.add(p);
    });
  } else plainTrap(g, jaws);
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 24), basicC(0x7dff9a, 0.0, true));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; g.add(glow);
  return { g, jaws, glow };
}
// plain shapes until the model is here
function plainTrap(g, jaws) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 20), toonC(0x6a6a72, 0x202028, 0.3));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  for (const side of [-1, 1]) {
    const jaw = new THREE.Group(); jaw.position.set(0, 0.05, side * 0.05); g.add(jaw);
    for (let i = 0; i < 5; i++) {
      const t = part(GEO.cone, toonC(0xc8ccd4, 0x404048, 0.3), 0.05, 0.14, 0.05, -0.28 + i * 0.14, 0, side * 0.32, false);
      t.rotation.x = side * Math.PI / 2; jaw.add(t);
    }
    jaws.push(jaw);
  }
}

export function placeTrap() {
  const p = G.player, s = p.stats;
  if ((p.trapCd || 0) > 0) return false;
  if (p.mana < TRAP.cost) return 'mana';
  p.mana -= TRAP.cost; p.trapCd = TRAP.cd; p.castShow = 0.2;
  G.traps = (G.traps || []).filter((t) => t.group === G.levelGroup && !t.gone);
  while (G.traps.length >= TRAP.max) removeTrap(G.traps.shift());
  // emergency switch: the nearest foe in reach that is about to strike gets the trap thrown under it
  let target = null, best = TRAP.snapReach;
  for (const e of G.enemies) {
    if (e.dead || e.isBoss || e.prop || (e.unique && e.ghost) || airborne(e) || (e.snareT || 0) > 0 || !threatening(e) || gateBetween(p.pos.x, p.pos.z, e.pos.x, e.pos.z)) continue;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - (e.r || 0.5);
    if (d <= best) { best = d; target = e; }
  }
  const x = target ? target.pos.x : p.pos.x, z = target ? target.pos.z : p.pos.z;
  const m = makeTrapMesh();
  m.g.position.set(x, 0, z);
  G.levelGroup.add(m.g);
  const t = { x, z, t: 0, mesh: m, group: G.levelGroup, sprung: null, gone: false };
  G.traps.push(t);
  sfx('trapSet');
  spawnParticles(p.pos.x, 0.15, p.pos.z, 6, 0xb8a890, { speed: 1.5, up: 0.6, life: 0.35 });
  if (target) {
    t.t = TRAP.arm;
    // a streak of sparks from the hero to the foe sells the throw
    for (let i = 1; i <= 5; i++) { const k = i / 6; spawnParticles(p.pos.x + (x - p.pos.x) * k, 0.4, p.pos.z + (z - p.pos.z) * k, 2, 0x7dff9a, { speed: 0.6, up: 0.4, life: 0.25 }); }
    spring(t, target);
  }
  return true;
}
function removeTrap(t) { t.gone = true; t.group?.remove(t.mesh.g); if (t.sprung?.exposedBy === t) { t.sprung.exposedT = 0; t.sprung.exposedBy = null; } }

export function updateTraps(dt) {
  const p = G.player;
  if (p) p.trapCd = (p.trapCd || 0) - dt;
  if (!G.traps?.length) return;
  for (const t of G.traps) {
    if (t.gone) continue;
    if (t.group !== G.levelGroup) { t.gone = true; continue; }
    t.t += dt;
    const { jaws, glow } = t.mesh;
    if (t.pullT > 0) pullStep(t, dt);
    if (t.sprung) {
      // jaws closed; the trap lingers while it holds its prey, then crumbles
      const e = t.sprung;
      if (e.exposedT > 0 && e.exposedBy === t) { // only the trap that bit last runs the window down
        e.exposedT -= dt;
        // the exposed elite: a pulsing green-gold halo in the jaws, so the bonus window is visible
        glow.material.color.setHex(0x9dffb0);
        glow.material.opacity = e.exposedT > 0 && !e.dead ? 0.45 + 0.3 * Math.sin(t.t * 14) : 0;
        glow.scale.setScalar(1.6 + 0.25 * Math.sin(t.t * 7) + (e.r || 0.5));
        if (Math.random() < dt * 8) spawnParticles(e.pos.x + (Math.random() - 0.5) * e.r * 2, 0.15, e.pos.z + (Math.random() - 0.5) * e.r * 2, 1, [0x7dff9a, 0xffd860], { speed: 0.4, up: 1.6, life: 0.5 });
        if (e.exposedT <= 0 || e.dead) { e.exposedT = 0; glow.material.opacity = 0; }
      }
      if (e.dead || (e.snareT || 0) <= 0) { t.fade = (t.fade || 0) + dt; t.mesh.g.scale.setScalar(Math.max(0.01, 1 - t.fade * 3)); if (t.fade > 0.35 && !(t.pullT > 0)) removeTrap(t); }
      else t.mesh.g.position.set(e.pos.x, 0, e.pos.z);
      continue;
    }
    if (t.t > TRAP.life) { removeTrap(t); continue; }
    const armed = t.t >= TRAP.arm;
    glow.material.opacity = armed ? 0.25 + 0.15 * Math.sin(t.t * 4) : 0.08;
    if (!armed) continue;
    for (const e of G.enemies) {
      if (e.dead || e.isBoss || e.prop || (e.unique && e.ghost) || airborne(e) || (e.snareT || 0) > 0) continue;
      if (Math.hypot(e.pos.x - t.x, e.pos.z - t.z) > TRAP.radius + e.r * 0.5 || gateBetween(t.x, t.z, e.pos.x, e.pos.z)) continue;
      spring(t, e);
      break;
    }
  }
  G.traps = G.traps.filter((t) => !t.gone);
}

function spring(t, e) {
  const broke = threatening(e);
  const hold = tough(e) ? (broke ? TRAP.breakHold : TRAP.eliteHold) : TRAP.hold;
  t.sprung = e; e.snareT = hold; e.snareMax = hold; e.active = true;
  if (tough(e)) { e.exposedT = hold; e.exposedBy = t; }
  e.kbx = 0; e.kbz = 0;
  for (const [i, jaw] of t.mesh.jaws.entries()) jaw.rotation.x = (i ? -1 : 1) * 1.25;
  t.mesh.glow.material.opacity = 0;
  t.mesh.g.position.set(e.pos.x, 0, e.pos.z);
  sfx('trapSnap');
  flashRing(e.pos.x, e.pos.z, 1.1, 0x7dff9a, 0.35);
  spawnParticles(e.pos.x, 0.3, e.pos.z, 10, [0xc8ccd4, 0x7dff9a], { speed: 3, up: 1.5, life: 0.4 });
  if (broke) {
    // the interrupt has to read at a glance: gold burst, a jolt and a big label (entities.js stays quiet)
    e.brokeShown = true;
    flashRing(e.pos.x, e.pos.z, 2.2, 0xffd860, 0.45);
    spawnParticles(e.pos.x, 0.9, e.pos.z, 16, [0xffd860, 0xfff2b0], { speed: 4.5, up: 2, life: 0.5 });
    shake(0.35);
    dmgNum(e.pos, tough(e) ? 'Attack broken!' : 'Broken!', '#ffd860', true);
  } else dmgNum(e.pos, tough(e) ? 'Snared!' : 'Snared', '#7dff9a', false);
  if (tough(e)) dmgNum({ x: e.pos.x + 1.0, z: e.pos.z + 0.6 }, `Exposed +${Math.round(TRAP.eliteBonus * 100)}%`, '#9dffb0', true, 'exposed');
  startPull(t, e);
}

// the vortex: every small ordinary foe within reach is held at once and dragged to the jaws over pull.time
function startPull(t, src) {
  const P = TRAP.pull, cx = t.mesh.g.position.x, cz = t.mesh.g.position.z;
  t.cx = cx; t.cz = cz; t.pulled = [];
  for (const e of G.enemies) {
    if (e === src || !pullable(e)) continue;
    const d = Math.hypot(e.pos.x - cx, e.pos.z - cz);
    if (d > P.radius || gateBetween(cx, cz, e.pos.x, e.pos.z)) continue;
    const hold = P.time + P.hold;
    e.snareT = Math.max(e.snareT || 0, hold); e.snareMax = e.snareT; e.active = true;
    e.kbx = 0; e.kbz = 0;
    t.pulled.push({ e, rest: 0.45 + (src.r || 0.5) + (e.r || 0.4), v: Math.max(0, d - 0.9) / P.time });
  }
  t.pullT = t.pulled.length ? P.time : 0;
  if (!t.pulled.length) return;
  flashRing(cx, cz, P.radius, 0x7dff9a, P.time + 0.1);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = P.radius * 0.8;
    spawnParticles(cx + Math.sin(a) * r, 0.3, cz + Math.cos(a) * r, 1, [0x7dff9a, 0xc8ffd4], { speed: 0.8, up: 0.5, life: 0.4 });
  }
  dmgNum({ x: cx, z: cz }, `Pulled ×${t.pulled.length}`, '#7dff9a', false);
}

function pullStep(t, dt) {
  t.pullT -= dt;
  for (const { e, rest, v } of t.pulled) {
    if (e.dead) continue;
    const dx = t.cx - e.pos.x, dz = t.cz - e.pos.z, d = Math.hypot(dx, dz);
    if (d <= rest) continue;
    const step = Math.min(d - rest, v * dt);
    // a slight swirl so it reads as a vortex, not a straight tug
    moveCircle(e, (dx / d) * step + (-dz / d) * step * 0.35, (dz / d) * step + (dx / d) * step * 0.35);
    e.face += dt * 9;
    if (Math.random() < dt * 20) spawnParticles(e.pos.x, 0.2, e.pos.z, 1, 0x7dff9a, { speed: 0.6, up: 0.4, life: 0.25 });
  }
  if (t.pullT <= 0) t.pulled = [];
}

// for the HUD
export const trapReady = () => { const p = G.player; return p && (p.trapCd || 0) <= 0; };
