// The stage around the Archon (docs/adr/0124-archon-finale.md): the pillars of his sanctum carry bowls of fire that follow the
// scene, and when Seraphfall's song breaks loose a ring of flame projectors fires around the hall, on the beat.
//   change     the three flames of heaven kindle the bowls, one step brighter each; with the light they go out
//   the song   at the drop everything fires at once under one white flash; from then on the bowls burn red and the jets
//              follow a score of four bars; nothing of it hurts anyone, it all stands outside the floor or above the heads
//   his end    the bowls burn gold again when he stands there once more
// All jets are one instanced mesh, so the whole ring is a single draw call. updateBoss calls updateStage.
import * as THREE from 'three';
import { G } from './state.js';
import { W, T } from './dungeon.js';
import { CAM_YAW } from './input.js';
import { makeFire } from './fire.js';
import { spawnParticles } from './gfx.js';
import { sfx } from './audio.js';
import { setNum } from './quote.js';
import { PAL, FIRE_HEAD, FIRE_COLUMN, burnRing } from './archonfx.js';

export const PYRO = {
  jets: 24,                      // around the hall
  back: 9.5, front: 2.6,         // how high they burn behind the fight and between it and the camera
  capital: 3.4,                  // the flame that leaves a pillar's bowl
  hold: [0.95, 0.2],             // seconds at full height: the drop, a beat
  flash: 0.55,                   // the white flash of the drop fades in this time
  loud: 0.15,                    // life below which every bar is a full salvo (as ACTS.finale)
};
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
const rand = (a, b) => a + Math.random() * (b - a);

// ---------------------------------------------------------------- the jets
// thin where they leave the nozzle, a rolling ball of fire at the top
const VERT = /* glsl */`
attribute vec4 aJet; // k, grow, time, white
varying vec3 vP; varying float vF; varying vec4 vJet;
void main() {
  vP = position + vec3(aJet.w * 9.0, 0.0, aJet.w * 4.0); vJet = aJet;
  float y = position.y, w = 0.16 + 0.84 * pow(y, 0.8) * (1.0 - 0.35 * smoothstep(0.8, 1.0, y));
  vec3 p = vec3(position.x * w, y, position.z * w);
  vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * vec3(normal.x, 0.0, normal.z) + vec3(0.0, 0.0, 1e-4));
  vF = abs(n.z);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;
const TUBE = new THREE.CylinderGeometry(1, 1, 1, 20, 10, true).translate(0, 0.5, 0);
const P = PAL.fire;
function jetMesh(n) {
  const geo = new THREE.InstancedBufferGeometry(); geo.index = TUBE.index; for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, TUBE.attributes[k]);
  const jet = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); jet.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aJet', jet);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uDeep: { value: P.deep }, uMid: { value: P.mid }, uCore: { value: P.core } }, vertexShader: VERT,
    // the column of archonfx.js, with every jet's own values instead of one uniform for all
    fragmentShader: `varying vec4 vJet;\n#define uT vJet.z\n#define uK vJet.x\n#define uGrow vJet.y\n#define uWhite 0.35\n${FIRE_HEAD}${FIRE_COLUMN}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.renderOrder = 4; m.userData.sky = 'rift'; // the opening leaves it alone
  m.userData.jet = jet; return m;
}
/** Drawn once, unseen, as the level loads: the graphics card compiles the jets there and not on the drop. */
export function warmPyro(parent) {
  const m = jetMesh(1); m.scale.setScalar(1e-4); m.onAfterRender = () => { m.onAfterRender = () => {}; m.visible = false; }; parent.add(m);
}

let S = null; // { b, pillars, jets, mesh, heat }
/** 0..1: how much fire is in the air; the lights of the hall answer to it (entities.js updateDark). */
export const pyroHeat = () => S?.heat || 0;

function rim(b) { // evenly spaced spots just outside the floor
  const r = b.arena, cx = r.cx - 0.5, cz = r.cy - 0.5, g = G.map.grid, pts = [];
  const floor = (x, z) => { const i = Math.round(z) * W + Math.round(x); return G.map.roomId[i] === b.room && (g[i] === T.FLOOR || g[i] === T.PILLAR); };
  for (let i = 0; i < 180; i++) {
    const a = i / 180 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a); let d = 1; while (d < 40 && floor(cx + dx * d, cz + dz * d)) d += 0.1;
    pts.push([cx + dx * (d + 0.45), cz + dz * (d + 0.45)]);
  }
  const len = pts.map((p, i) => Math.hypot(p[0] - pts[(i + 1) % 180][0], p[1] - pts[(i + 1) % 180][1])), all = len.reduce((x, y) => x + y, 0);
  const out = []; let next = 0, sum = 0;
  pts.forEach((p, i) => { if (sum >= next && out.length < PYRO.jets) { out.push(p); next += all / PYRO.jets; } sum += len[i]; });
  return { pts: out, cx, cz };
}
function build(b) {
  const { pts, cx, cz } = rim(b), jets = [];
  const far = Math.max(...pts.map(([x, z]) => Math.hypot(x - cx, z - cz)));
  pts.forEach(([x, z], i) => {
    const front = ((x - cx) * Math.sin(CAM_YAW) + (z - cz) * Math.cos(CAM_YAW)) / far; // 1 = between the fight and the camera
    const h = PYRO.back + (PYRO.front - PYRO.back) * sm((front + 0.35) / 0.8);
    jets.push({ x, y: -0.4, z, h, r: 0.55 + h * 0.085, i, t: 9, hold: 0, k: 0, seed: rand(0, 20) });
  });
  const pillars = (G.built?.pillars || []).filter((p) => G.map.roomId[Math.round(p.position.z) * W + Math.round(p.position.x)] === b.room).map((g) => {
    const y = g.userData.bowl ?? 2.4, x = g.position.x, z = g.position.z, gold = makeFire(0.34, 1.25, 'heaven'), red = makeFire(0.34, 1.25, 'hell');
    for (const f of [gold, red]) { f.position.set(x, y + 0.6, z); f.scale.setScalar(0.001); f.visible = false; G.levelGroup.add(f); }
    jets.push({ x, y, z, h: PYRO.capital, r: 0.5, i: -1, t: 9, hold: 0, k: 0, seed: rand(0, 20) });
    return { x, y, z, gold, red, kg: 0, kr: 0 };
  });
  S = { b, group: G.levelGroup, pillars, jets, heat: 0, flash: 9, lit: 0 };
}
function ignite() { // the mesh is made with the change, long before it is needed
  if (S.mesh) return;
  S.mesh = jetMesh(S.jets.length); G.levelGroup.add(S.mesh);
  const m = new THREE.Matrix4(); S.jets.forEach((j, i) => S.mesh.setMatrixAt(i, m.makeScale(j.r, j.h, j.r).setPosition(j.x, j.y, j.z)));
  S.mesh.visible = false;
}
function fire(j, hold, k) {
  j.t = 0; j.hold = hold; j.k = k;
  if (j.i < 0) return;
  const n = hold > 0.5 ? 10 : 3;
  spawnParticles(j.x, 0.3, j.z, n, P.spark, { tex: 'spark', speed: 2.5, up: 6 + j.h * 0.7, grav: 9, life: 1.1, size: 0.1, spread: 0.3 });
  spawnParticles(j.x, j.h * 0.6, j.z, n - 1, P.spark, { tex: 'ember', speed: 1.8, up: 2.4, grav: -0.8, drag: 1, life: 1.8, size: 0.09, spread: 0.9 });
  if (hold > 0.5) spawnParticles(j.x, j.h * 0.7, j.z, 2, [0x120608, 0x2a0c0a], { tex: 'smoke', speed: 1, up: 1.8, life: 2.2, size: 1.1, spread: 0.8, alpha: 0.5 });
}
const salvo = (which, hold = PYRO.hold[1], k = 1) => { if (!S) return; ignite(); let n = 0; for (const j of S.jets) if (which(j)) { fire(j, hold, k); n++; } if (n) { S.heat = Math.max(S.heat, Math.min(1, n / PYRO.jets) * k); } };

/** The drop: the picture turns white for a blink and everything fires at once. */
export function pyroDrop(b) {
  if (!S || S.b !== b) return;
  salvo(() => true, PYRO.hold[0], 1.35); S.flash = 0; sfx('pyroBig');
}
/** Beat n since the drop. The score: a full salvo, a wave around the hall, left against right, a double wave. */
export function pyroBeat(b, n) {
  if (!S || S.b !== b || n < 1) return;
  const N = PYRO.jets, k = n % 4, bar = Math.floor(n / 4) % 4, ring = (f) => (j) => j.i >= 0 && f(j.i);
  if (b.hp / b.maxHp < PYRO.loud && k === 0) { salvo(() => true, 0.35, 1.15); sfx('pyroJet'); return; } // the last bars
  if (bar === 0) { if (k === 0) { salvo(() => true, 0.35, 1.1); sfx('pyroJet'); } return; }
  if (bar === 1) { salvo(ring((i) => Math.floor(i / N * 4) === k)); sfx('pyroJet'); return; }
  if (bar === 2) { if (k % 2 === 0) { salvo(ring((i) => i % 2 === k / 2)); sfx('pyroJet'); } return; }
  salvo(ring((i) => { const q = Math.floor(i / N * 8); return q === k || q === k + 4; }), k === 3 ? 0.35 : undefined); sfx('pyroJet');
}
/** Flame n (1..3) of the change flares up: the bowls take it. */
export function kindle(b, n) {
  if (!S || S.b !== b) return;
  S.lit = [0, 0.45, 0.8, 1.35][n]; if (n === 3) S.outAt = 0.5; ignite();
  for (const p of S.pillars) spawnParticles(p.x, p.y + 0.3, p.z, 5 + n * 3, PAL.holy.spark, { tex: 'spark', speed: 2.2, up: 4, grav: 8, life: 0.7, size: 0.09, spread: 0.3 });
}

const flashEl = () => (typeof document === 'undefined' ? null : document.querySelector('#opening .of'));
/** Every frame of the fight, from updateBoss. mended: he stands there again (his end). pulse: the song's beat, 1 on it. */
export function updateStage(b, dt, { mended = false, pulse = 0 } = {}) {
  if (G.lab || !G.levelGroup) return;
  if (!S || S.b !== b || S.group !== G.levelGroup) { if (!b.active || !G.map?.roomId) return; clearPyro(); build(b); }
  const sings = b.act === 3 && b.sing?.dropped && !b.dead;
  if (S.outAt !== undefined && (S.outAt -= dt) <= 0) { S.outAt = undefined; S.lit = 0; }
  const gold = b.dead ? (mended ? 0.95 : 0) : b.transT !== undefined ? S.lit : 0, red = sings ? 0.75 + 0.55 * pulse : 0;
  for (const p of S.pillars) {
    p.kg += (gold - p.kg) * Math.min(1, dt * (gold > p.kg ? 7 : 3)); p.kr += (red - p.kr) * Math.min(1, dt * (red > p.kr ? 14 : 6));
    for (const [f, k] of [[p.gold, p.kg], [p.red, p.kr]]) { f.visible = k > 0.02; if (f.visible) f.scale.setScalar(k); }
  }
  S.heat *= Math.exp(-dt * 3.2);
  if (S.flash < PYRO.flash) { S.flash += dt; const el = flashEl(); if (el) setNum(el, 'opacity', S.flash >= PYRO.flash ? 0 : 0.96 * (1 - sm((S.flash - 0.06) / (PYRO.flash - 0.06)))); }
  if (!S.mesh) return;
  const a = S.mesh.userData.jet.array; let any = false;
  S.jets.forEach((j, i) => {
    j.t += dt; const out = j.t - j.hold, k = j.t > 8 ? 0 : j.k * sm(j.t / 0.05) * (out < 0 ? 1 : (1 - cl(out / 0.55)) ** 1.5);
    a[i * 4] = k * 1.5; a[i * 4 + 1] = 0.12 + 1.05 * sm(j.t / 0.16); a[i * 4 + 2] = j.seed + j.t * 1.5; a[i * 4 + 3] = j.seed; if (k > 0.004) any = true;
  });
  S.mesh.visible = any; if (any) S.mesh.userData.jet.needsUpdate = true;
}
export function clearPyro() {
  if (!S) return;
  if (S.flash < PYRO.flash) { const el = flashEl(); if (el) setNum(el, 'opacity', 0); }
  if (S.mesh) { S.mesh.removeFromParent(); S.mesh.geometry.dispose(); S.mesh.material.dispose(); }
  for (const p of S.pillars) { p.gold.removeFromParent(); p.red.removeFromParent(); }
  S = null;
}
if (typeof window !== 'undefined') window.__pyro = { state: () => S && { jets: S.jets.filter((j) => j.i >= 0).map((j) => [+j.x.toFixed(1), +j.z.toFixed(1), +j.h.toFixed(1)]), burning: S.jets.filter((j) => j.t < j.hold + 0.5).length, pillars: S.pillars.map((p) => [+p.kg.toFixed(2), +p.kr.toFixed(2)]), heat: S.heat }, drop: () => S && pyroDrop(S.b), PYRO }; // tests
