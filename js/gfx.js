// Shared rendering helpers: toon materials, outlines, particles (re-exported from particles.js), telegraph decals, primitive cache.
import * as THREE from 'three';
import { G } from './state.js';

const grad = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;

export function toon(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
}
const matCache = new Map();
export function toonC(color, emissive = 0, ei = 0) {
  const k = `${color}|${emissive}|${ei}`;
  if (!matCache.has(k)) matCache.set(k, toon(color, emissive ? { emissive, emissiveIntensity: ei } : {}));
  return matCache.get(k);
}
const basicCache = new Map();
export function basicC(color, opacity = 1, additive = false) {
  const k = `${color}|${opacity}|${additive}`;
  if (!basicCache.has(k)) basicCache.set(k, new THREE.MeshBasicMaterial({
    color, transparent: opacity < 1 || additive, opacity, depthWrite: !(opacity < 1 || additive),
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  }));
  return basicCache.get(k);
}

export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 14, 10),
  sphereLo: new THREE.SphereGeometry(1, 8, 6),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
  circle: new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
  ring: new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2),
  torus: new THREE.TorusGeometry(1, 0.08, 6, 24),
  plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
};

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x120a10, side: THREE.BackSide });
// Build a mesh with an inverted-hull outline for a painterly cartoon look.
export function part(geo, mat, sx, sy, sz, x = 0, y = 0, z = 0, outline = true) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = true;
  if (outline) {
    const o = new THREE.Mesh(geo, outlineMat);
    o.scale.setScalar(1.09); o.castShadow = false;
    m.add(o);
  }
  return m;
}

// ------------------------------------------------------------- particles (textured, see particles.js)
export { initParticles, spawnParticles, updateParticles, clearParticles, particleCount, FX } from './particles.js';

// ------------------------------------------------------------- telegraphs (ground warnings)
// shape: 'circle' {x,z,r} or 'line' {x,z,len,width,angle}
export function addTelegraph(o) {
  const g = new THREE.Group();
  if (o.shape === 'cone') o.geo = new THREE.CircleGeometry(1, 28, -o.half, o.half * 2).rotateX(-Math.PI / 2);
  const shapeGeo = o.shape === 'line' ? GEO.plane : o.geo || GEO.circle;
  const fill = new THREE.Mesh(shapeGeo, new THREE.MeshBasicMaterial({ color: o.color ?? 0xff2a2a, transparent: true, opacity: 0.22, depthWrite: false }));
  const prog = new THREE.Mesh(shapeGeo, new THREE.MeshBasicMaterial({ color: o.color ?? 0xff2a2a, transparent: true, opacity: 0.45, depthWrite: false }));
  g.add(fill, prog);
  if (o.shape === 'line') {
    fill.scale.set(o.width, 1, o.len); fill.position.z = o.len / 2;
    prog.position.z = 0; prog.scale.set(o.width, 1, 0.001);
    g.rotation.y = o.angle;
  } else if (o.shape === 'cone') {
    fill.scale.set(o.r, 1, o.r);
    g.rotation.y = o.angle - Math.PI / 2;
  } else {
    fill.scale.set(o.r, 1, o.r);
    const rim = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: o.color ?? 0xff2a2a, transparent: true, opacity: 0.8, depthWrite: false }));
    rim.scale.set(o.r, 1, o.r); g.add(rim);
  }
  g.position.set(o.x, 0.04, o.z);
  G.scene.add(g);
  const t = { ...o, group: g, prog, t: 0 };
  G.telegraphs.push(t);
  return t;
}
// Is (x, z) inside telegraph t (pad widens it, e.g. by the hero's radius)? Lines run from (x, z) along `angle`
// (world direction sin/cos), cones open around `angle` by `half`. Telegraphs marked `safe` (a ghost's landing
// spot) and finished ones never count.
export function inTelegraph(t, x, z, pad = 0) {
  return !t.dead && !t.safe && t.t < t.dur && telegraphCovers(t, x, z, pad);
}
// the shape test alone, whether or not the warning is still live
export function telegraphCovers(t, x, z, pad = 0) {
  const dx = x - t.x, dz = z - t.z;
  if (t.shape === 'line') {
    const along = dx * Math.sin(t.angle) + dz * Math.cos(t.angle), side = Math.abs(dx * Math.cos(t.angle) - dz * Math.sin(t.angle));
    return along > -pad && along < t.len + pad && side < t.width / 2 + pad;
  }
  const d = Math.hypot(dx, dz);
  if (d > t.r + pad) return false;
  if (t.shape !== 'cone' || d < 0.3) return true;
  let a = Math.atan2(dx, dz) - t.angle;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.abs(a) <= t.half;
}
// every live red warning that covers (x, z)
export function telegraphsAt(x, z, pad = 0) { return G.telegraphs.filter((t) => inTelegraph(t, x, z, pad)); }
export function updateTelegraphs(dt) {
  for (let i = G.telegraphs.length - 1; i >= 0; i--) {
    const t = G.telegraphs[i];
    t.t += dt;
    const k = Math.min(1, t.t / t.dur);
    if (t.shape === 'line') { t.prog.scale.set(t.width, 1, Math.max(0.001, t.len * k)); t.prog.position.z = t.len * k / 2; }
    else t.prog.scale.set(t.r * k, 1, t.r * k);
    if (t.t >= t.dur || t.dead) {
      if (!t.dead && t.onFire) t.onFire(t);
      G.scene.remove(t.group);
      t.group.traverse((m) => m.material && m.material.dispose());
      if (t.geo) t.geo.dispose();
      G.telegraphs.splice(i, 1);
    }
  }
}
export function clearTelegraphs() {
  for (const t of G.telegraphs) G.scene.remove(t.group);
  G.telegraphs.length = 0;
}

// Expanding flash ring for explosions / slams
const flashes = [];
export function flashRing(x, z, r, color, dur = 0.35) {
  const m = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.set(x, 0.08, z);
  G.scene.add(m);
  flashes.push({ m, r, dur, t: 0 });
}
export function slashArc(x, z, angle, radius, arc, color) {
  const geo = new THREE.RingGeometry(radius * 0.35, radius, 20, 1, -arc / 2, arc).rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.position.set(x, 0.75, z);
  m.rotation.y = angle - Math.PI / 2;
  G.scene.add(m);
  flashes.push({ m, r: 0, dur: 0.16, t: 0, arc: true });
}
export function updateFlashes(dt) {
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i]; f.t += dt;
    const k = f.t / f.dur;
    if (!f.arc) f.m.scale.setScalar(0.2 + f.r * Math.sqrt(k));
    f.m.material.opacity = 0.9 * (1 - k);
    if (k >= 1) { G.scene.remove(f.m); f.m.material.dispose(); if (f.arc) f.m.geometry.dispose(); flashes.splice(i, 1); }
  }
}
export function clearFlashes() { for (const f of flashes) G.scene.remove(f.m); flashes.length = 0; }
