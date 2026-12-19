// Ghost glide: instead of teleporting, wraiths (and Blinking elites) flicker for a moment as a tell,
// then streak to their new spot as a translucent blur that leaves a veil of afterimages behind.
// The flicker plus a faint ring on the floor at the destination keep it readable and fair.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from './state.js';
import { addTelegraph, spawnParticles } from './gfx.js';
import { sfx } from './audio.js';

// ---------------------------------------------------------------- tuning
export const GLIDE = {
  flicker: 0.38,      // seconds of tell before the dash (shades)
  flickerElite: 0.48, // Blinking elites hit harder, so they telegraph a little longer
  speed: 17,          // units per second during the dash
  minDash: 0.16, maxDash: 0.5,
  ghostOpacity: 0.28, // how see-through the body is mid-dash
  afterEvery: 0.035,  // seconds between afterimages
  afterLife: 0.32,
  landCd: 0.45,       // no shot right on arrival
};

const ease = (k) => 0.5 - Math.cos(Math.PI * k) / 2;

// one translucent clone per original material, shared by all ghosts
const ghostMats = new WeakMap();
function ghostOf(mat) {
  let g = ghostMats.get(mat);
  if (!g) {
    g = mat.clone();
    g.transparent = true; g.depthWrite = false; g.opacity = GLIDE.ghostOpacity;
    if (g.emissive) { g.emissive = (mat.emissive?.clone() || new THREE.Color()).lerp(mat.color || new THREE.Color(0xffffff), 0.6); g.emissiveIntensity = 0.9; }
    ghostMats.set(mat, g);
  }
  return g;
}

// Start a glide toward (tx, tz). The caller has already checked the path is clear.
export function startGlide(e, tx, tz, o = {}) {
  const flicker = o.flicker ?? GLIDE.flicker;
  const dist = Math.hypot(tx - e.pos.x, tz - e.pos.z);
  const dash = Math.min(GLIDE.maxDash, Math.max(GLIDE.minDash, dist / GLIDE.speed));
  const color = o.color ?? 0x9a6ad0;
  e.glide = { phase: 'flicker', t: 0, flicker, dash, fx: e.pos.x, fz: e.pos.z, tx, tz, color, afterT: 0, outlined: true };
  // the tell on the floor: a faint ring where it will land
  e.glide.ring = addTelegraph({ shape: 'circle', x: tx, z: tz, r: 0.55, dur: flicker + dash, color });
  sfx('ghostFlicker');
}

// Runs instead of the normal AI while e.glide is set. Returns true while gliding.
export function updateGlide(e, dt) {
  const gl = e.glide; if (!gl) return false;
  const m = e.model;
  gl.t += dt;
  if (gl.phase === 'flicker') {
    // stutter in place: jitter and blink between solid and ghost
    const on = Math.floor(gl.t * 26) % 2 === 0;
    setGhost(e, on);
    m.body.position.x = (Math.random() - 0.5) * 0.08;
    m.body.position.y = 0.2 + Math.sin(e.bob * 2) * 0.1;
    const da = Math.atan2(gl.tx - e.pos.x, gl.tz - e.pos.z) - e.face;
    e.face += Math.atan2(Math.sin(da), Math.cos(da)) * Math.min(1, dt * 10);
    if (Math.random() < dt * 30) spawnParticles(e.pos.x, 0.9, e.pos.z, 1, [gl.color, 0x302040], { speed: 0.6, up: 1.2, grav: -1, life: 0.4, spread: 0.6 });
    if (gl.t >= gl.flicker) {
      gl.phase = 'dash'; gl.t = 0;
      m.body.position.x = 0;
      setGhost(e, true);
      e.kbx = e.kbz = 0;
      spawnParticles(e.pos.x, 0.9, e.pos.z, 10, [gl.color, 0x302040], { speed: 1.6, up: 1.5, life: 0.45 });
      sfx('ghostGlide');
    }
    return true;
  }
  // dash: ease along the straight line, ghosting through anything that isn't a wall
  const k = Math.min(1, gl.t / gl.dash);
  const s = ease(k);
  e.pos.x = gl.fx + (gl.tx - gl.fx) * s;
  e.pos.z = gl.fz + (gl.tz - gl.fz) * s;
  m.body.position.y = 0.35;
  m.body.rotation.x = 0.45 * Math.sin(Math.PI * k); // lean into the motion
  gl.afterT -= dt;
  if (gl.afterT <= 0) { gl.afterT = GLIDE.afterEvery; afterimage(e, gl.color); }
  if (Math.random() < 0.7) spawnParticles(e.pos.x, 0.8, e.pos.z, 2, [gl.color, 0xe8dcff, 0x302040], { speed: 0.4, up: 0.6, grav: -0.6, life: 0.5, spread: 0.5, glow: true, size: 0.1 });
  if (k >= 1) endGlide(e);
  return true;
}

export function endGlide(e) {
  const gl = e.glide; if (!gl) return;
  if (gl.ring) gl.ring.dead = true;
  setGhost(e, false);
  e.model.body.position.x = 0; e.model.body.rotation.x = 0;
  e.cd = Math.max(e.cd, GLIDE.landCd); e.kbx = e.kbz = 0;
  spawnParticles(e.pos.x, 0.9, e.pos.z, 8, [gl.color, 0xffffff], { speed: 1.2, up: 1, life: 0.35 });
  e.glide = null;
}

// Swap the body to the shared translucent clones (and hide outlines) or back. Hit flashes keep working:
// the flash code stores the original in userData.mat, so we seed it before the first swap.
function setGhost(e, on) {
  if (e._ghost === on) return;
  e._ghost = on;
  e.model.group.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (o.material.side === THREE.BackSide) { o.visible = !on; return; }
    if (e.flash > 0) return; // the flash owns the material right now; it restores the original after
    o.userData.mat = o.userData.mat || o.material;
    o.material = on ? ghostOf(o.userData.mat) : o.userData.mat;
  });
}

// ---------------------------------------------------------------- afterimages (the veil)
const afters = [];
function afterimage(e, color) {
  const src = e.model.body;
  const c = e.model.rig ? SkeletonUtils.clone(src) : src.clone(true); // a rigged body freezes its current pose
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending });
  c.traverse((o) => { if (o.isMesh) { if (o.material?.side === THREE.BackSide) o.visible = false; else { o.material = mat; o.castShadow = false; } } });
  c.position.set(e.pos.x, src.position.y, e.pos.z);
  c.rotation.set(src.rotation.x, e.face, 0);
  c.scale.setScalar(e.scale || 1);
  G.levelGroup.add(c);
  afters.push({ c, mat, t: 0 });
}
export function updateAfterimages(dt) {
  for (let i = afters.length - 1; i >= 0; i--) {
    const a = afters[i]; a.t += dt;
    const k = a.t / GLIDE.afterLife;
    a.mat.opacity = 0.38 * (1 - k);
    a.c.position.y += dt * 0.4;
    if (k >= 1 || !a.c.parent) { a.c.parent?.remove(a.c); a.mat.dispose(); afters.splice(i, 1); }
  }
}
