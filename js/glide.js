// Ghost glide: instead of teleporting, wraiths (and Blinking elites) flicker for a moment as a tell,
// then streak to their new spot as a translucent blur that leaves a veil of afterimages behind.
// The flicker plus a faint ring on the floor at the destination keep it readable and fair.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from './state.js';
import { addTelegraph, spawnParticles } from './gfx.js';
import { sfx } from './audio.js';
import { loView } from './lod.js';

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
  e.glide.ring = addTelegraph({ shape: 'circle', x: tx, z: tz, r: 0.55, dur: flicker + dash, color, safe: true }); // a landing mark, not an attack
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
// Afterimages are pooled and share their materials. Cloning a rigged body per afterimage used to
// cost a fresh skeleton (and a bone texture on the GPU that was never freed) every 35 ms, and
// disposing the last afterimage material made three.js drop and recompile the shader on the next
// glide. Both hurt the frame rate badly while a ghost was zooming around (ADR 0026).
const SOFT = 0.2, SOFT_RISE = 0.08; // the hero's stride (stride.js): opacity (wraiths 0.38) and how fast it drifts up
const AFTER_STEPS = 8;  // opacity steps; each (colour, step) pair is one shared material
const AFTER_CAP = 24;   // live afterimages per body kind; past that the veil just skips one
const afterMats = new Map();
function afterMat(color, step, soft) {
  const key = color * 32 + step + (soft ? 16 : 0);
  let m = afterMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: (soft ? SOFT : 0.38) * step / AFTER_STEPS, depthWrite: false, blending: THREE.AdditiveBlending });
    afterMats.set(key, m);
  }
  return m;
}

// Free clones per body kind (rig name, or the procedural body itself). Each clone keeps its own
// skeleton for good; reusing it only copies the source pose onto its bones.
// Rig names key a Map; procedural bodies key a WeakMap, so a dead enemy's pool goes with it.
const pools = new Map(), live = new Map(), bodyPools = new WeakMap(), bodyLive = new WeakMap();
const poolsOf = (key) => (typeof key === 'string' ? pools : bodyPools);
const liveOf = (key) => (typeof key === 'string' ? live : bodyLive);
function cloneBody(src, rigged) {
  // three.js copies userData through JSON, and a flashed or ghosted mesh keeps its material there (userData.mat): the copy
  // would encode every texture of the foe as a PNG, in the middle of the fight. The clone needs none of it.
  const kept = [];
  src.traverse((o) => { kept.push([o, o.userData]); o.userData = {}; });
  const c = rigged ? SkeletonUtils.clone(src) : src.clone(true);
  for (const [o, data] of kept) o.userData = data;
  const meshes = [];
  let bones = null;
  c.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false;
    // outline hulls and anything riding a bone (crowns, orbs, halos) stay out of the veil
    if (o.material?.side === THREE.BackSide || (rigged && !o.isSkinnedMesh)) { o.visible = false; return; }
    if (o.isSkinnedMesh && !bones) bones = o.skeleton.bones;
    if (o.isSkinnedMesh) o.geometry = loView(o.geometry); // a veil of blurs needs no full detail (lod.js, ADR 0083)
    meshes.push(o);
  });
  const nodes = []; if (!rigged) c.traverse((o) => nodes.push(o));
  return { c, meshes, bones, nodes, rigged };
}
function srcBones(src) {
  let b = null;
  src.traverse((o) => { if (!b && o.isSkinnedMesh && o.material?.side !== THREE.BackSide) b = o.skeleton.bones; });
  return b;
}
export const strideImage = (p, color) => afterimage(p, color, true);
function afterimage(e, color, soft = false) {
  const src = e.model.body, rigged = !!e.model.rig;
  const key = rigged ? e.model.rig.name ?? `hero:${e.model.rig.id}` : src;
  const lv = liveOf(key);
  if ((lv.get(key) || 0) >= AFTER_CAP) return;
  let pool = poolsOf(key).get(key); if (!pool) poolsOf(key).set(key, pool = []);
  const a = pool.pop() || cloneBody(src, rigged);
  if (rigged) { // freeze the current pose: copy bone transforms by index (same template, same order)
    const sb = srcBones(src);
    if (sb && a.bones) for (let i = 0; i < sb.length && i < a.bones.length; i++) {
      a.bones[i].position.copy(sb[i].position); a.bones[i].quaternion.copy(sb[i].quaternion); a.bones[i].scale.copy(sb[i].scale);
    }
  } else { // procedural: same tree as its source, so copy every node's pose in traversal order
    let i = 0;
    src.traverse((s) => { const d = a.nodes[i++]; if (d && d !== a.c) { d.position.copy(s.position); d.quaternion.copy(s.quaternion); d.scale.copy(s.scale); } });
  }
  a.key = key; a.color = color; a.soft = soft; a.t = 0; a.step = -1;
  a.c.visible = true;
  a.c.position.set(e.pos.x, src.position.y, e.pos.z);
  a.c.rotation.set(src.rotation.x, e.face, 0);
  a.c.scale.setScalar(e.scale || 1);
  G.levelGroup.add(a.c);
  lv.set(key, (lv.get(key) || 0) + 1);
  setAfterStep(a, AFTER_STEPS);
  afters.push(a);
}
function setAfterStep(a, step) {
  if (a.step === step) return;
  a.step = step;
  const m = afterMat(a.color, step, a.soft);
  for (const o of a.meshes) o.material = m;
}
function release(a) {
  a.c.parent?.remove(a.c);
  const lv = liveOf(a.key);
  lv.set(a.key, Math.max(0, (lv.get(a.key) || 1) - 1));
  poolsOf(a.key).get(a.key)?.push(a);
}
const afters = [];
export function updateAfterimages(dt) {
  for (let i = afters.length - 1; i >= 0; i--) {
    const a = afters[i]; a.t += dt;
    const k = a.t / GLIDE.afterLife;
    if (k >= 1 || !a.c.parent) { release(a); afters.splice(i, 1); continue; }
    setAfterStep(a, Math.max(1, Math.ceil(AFTER_STEPS * (1 - k))));
    a.c.position.y += dt * (a.soft ? SOFT_RISE : 0.4);
  }
}
