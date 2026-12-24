// Target lock for gamepad kiting (see docs/adr/0007).
// Hold LT (keyboard only: F; mouse: middle button pins the foe under the cursor) to lock onto an enemy: the hero keeps facing it, the left stick moves
// freely (backwards too) and every attack and skill goes to it. The lock picks the enemy you
// hit last; failing that, the nearest one in front of you. While locked, flick the right stick
// (keyboard: arrow keys) left or right to switch to the next enemy on that side.
// Without the lock, the light aim assist in entities.js (nearest enemy in movement direction) applies.
import * as THREE from 'three';
import { G } from './state.js';
import { In, CAM_YAW } from './input.js';
import { lineClear, gateBetween } from './dungeon.js';
import { sfx } from './audio.js';

export const LOCK = {
  range: 15,          // how far the lock reaches when it is taken
  keep: 19,           // the lock breaks beyond this distance
  lastHitFor: 8,      // seconds: "the enemy you hit last" counts this long
  frontCone: 1.3,     // radians, half-angle of the "in front of you" pick
  flick: 0.6,         // right stick deflection that counts as a switch flick
};

const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }; // no loop: ends for any number (ADR 0100)
const dirAngle = (x, z) => Math.atan2(x, z);

let marker = null, flickArmed = true;

const valid = (e, p, maxD) => e && !e.dead && e.active && G.enemies.includes(e)
  && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= maxD;
const seen = (e, p) => lineClear(p.pos.x, p.pos.z, e.pos.x, e.pos.z) || (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 1.5 && !gateBetween(p.pos.x, p.pos.z, e.pos.x, e.pos.z));

// Mark an enemy as the last one the player hit (called from damageEnemy).
export function noteHit(e) {
  const p = G.player; if (!p || e.dead) return;
  p.lastHit = e; p.lastHitT = G.time;
}

function pickTarget(p, dir) {
  // the mouse pins the foe under the cursor (middle button, ADR 0072)
  if (In.mouseLock && valid(G.hover, p, LOCK.keep)) return G.hover;
  if (p.lastHit && G.time - (p.lastHitT || 0) <= LOCK.lastHitFor && valid(p.lastHit, p, LOCK.range) && seen(p.lastHit, p)) return p.lastHit;
  let best = null, bs = 1e9;
  for (const e of G.enemies) {
    if (!valid(e, p, LOCK.range) || !seen(e, p)) continue;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    const a = Math.abs(angDiff(dirAngle(e.pos.x - p.pos.x, e.pos.z - p.pos.z), dir));
    // in front of you wins, anything else only as a fallback
    const score = d + a * 3 + (a > LOCK.frontCone ? 100 : 0);
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}

// Next enemy to the screen right (side = 1) or left (side = -1) of the current target.
// The camera sits at (sin CAM_YAW, cos CAM_YAW) looking back at the hero, so screen right is (cos, -sin) in XZ.
const RX = Math.cos(CAM_YAW), RZ = -Math.sin(CAM_YAW);
function switchTarget(p, side) {
  const cur = p.lock;
  let best = null, bs = 1e9;
  for (const e of G.enemies) {
    if (e === cur || !valid(e, p, LOCK.range) || !seen(e, p)) continue;
    const ox = e.pos.x - cur.pos.x, oz = e.pos.z - cur.pos.z;
    const across = (ox * RX + oz * RZ) * side, along = Math.abs(ox * -RZ + oz * RX);
    if (across <= 0.1) continue;
    const score = across + along * 0.6;
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}

// Call once per frame before the player acts. Returns the locked enemy or null.
export function updateLock(dt, moveDir) {
  const p = G.player;
  const want = In.held.lock && !p.dead && G.mode === 'play';
  if (!want) { p.lock = null; flickArmed = true; hideMarker(); return null; }
  if (p.lock && !valid(p.lock, p, LOCK.keep)) p.lock = null;
  if (!p.lock) {
    const t = pickTarget(p, moveDir ?? p.face);
    if (t) { p.lock = t; sfx('menu'); }
  }
  // switch: a flick of the right stick (or an arrow key) to the left or right
  const fx = In.aim.x;
  if (p.lock && flickArmed && Math.abs(fx) > LOCK.flick && Math.abs(fx) > Math.abs(In.aim.y) * 0.7) {
    const n = switchTarget(p, Math.sign(fx));
    if (n) { p.lock = n; sfx('menu'); }
    flickArmed = false;
  }
  if (Math.hypot(In.aim.x, In.aim.y) < 0.3) flickArmed = true;
  showMarker(p.lock, dt);
  return p.lock;
}

export const lockAngle = (p) => p.lock ? dirAngle(p.lock.pos.x - p.pos.x, p.lock.pos.z - p.pos.z) : null;

// ---------------------------------------------------------------- marker
function makeMarker() {
  const g = new THREE.Group();
  const flat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const red = flat(0xff1f3d), white = flat(0xffffff);
  // ground ring of four brackets: a white rim with a red core, so it reads on lit floors and over telegraphs
  const ring = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const a0 = i * Math.PI / 2 + 0.2, len = Math.PI / 2 - 0.4;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.74, 1.04, 16, 1, a0 - 0.04, len + 0.08).rotateX(-Math.PI / 2), white);
    const core = new THREE.Mesh(new THREE.RingGeometry(0.78, 1, 16, 1, a0, len).rotateX(-Math.PI / 2), red);
    rim.renderOrder = 10; core.renderOrder = 11; core.position.y = 0.001;
    ring.add(rim, core);
  }
  ring.position.y = 0.06;
  g.add(ring);
  // chevron floating above the head, pointing down
  const chevShape = (k) => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.42 * k, 0.4 * k); sh.lineTo(0, -0.08 * k); sh.lineTo(0.42 * k, 0.4 * k);
    sh.lineTo(0.24 * k, 0.4 * k); sh.lineTo(0, 0.14 * k); sh.lineTo(-0.24 * k, 0.4 * k); sh.closePath();
    return new THREE.ShapeGeometry(sh);
  };
  const chev = new THREE.Group();
  const cRim = new THREE.Mesh(chevShape(1.22), white), cCore = new THREE.Mesh(chevShape(1), red);
  cRim.position.y = -0.03; cCore.position.z = 0.01;
  cRim.renderOrder = 12; cCore.renderOrder = 13;
  chev.add(cRim, cCore);
  g.add(chev);
  g.userData = { ring, chev, t: 0 };
  g.visible = false;
  return g;
}

function showMarker(e, dt) {
  if (!e) { hideMarker(); return; }
  if (!marker) marker = makeMarker();
  if (marker.parent !== G.scene) G.scene.add(marker);
  const u = marker.userData; u.t += dt;
  const r = Math.max(0.55, e.r * 1.5);
  marker.visible = true;
  marker.position.set(e.pos.x, 0, e.pos.z);
  u.ring.scale.setScalar(r * (1 + Math.sin(u.t * 8) * 0.06));
  u.ring.rotation.y = u.t * 1.2;
  const h = e.isBoss ? 4.6 : 1.5 + e.r * 1.8;
  u.chev.position.set(0, h + Math.sin(u.t * 5) * 0.1, 0);
  if (G.camera) u.chev.quaternion.copy(G.camera.quaternion);
}

function hideMarker() { if (marker) marker.visible = false; }
