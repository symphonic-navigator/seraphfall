// Fire, light and sound of the Archon's fight (docs/adr/0123-archon-changes.md): everything that burns, tears or rings in
// it is drawn by one small family of shaders on a scrolling noise, in a few palettes: the heaven he comes from (holy), the
// choir in his chest (choir), what is left of him (blood; pale once his hall is red). The warnings on the floor stay as they are; these are what
// follows them. One-shot effects live in `live` and dispose of themselves; updateBoss calls updateArchonFx.
import * as THREE from 'three';
import { G } from './state.js';
import { spawnParticles } from './gfx.js';

const pal = (deep, mid, core, spark) => ({ deep: new THREE.Color(deep), mid: new THREE.Color(mid), core: new THREE.Color(core), spark });
export const PAL = {
  holy: pal(0xff8a1e, 0xffdc8c, 0xfffcf0, [0xffffff, 0xfff2c8, 0xffd27a]),
  choir: pal(0x5a14b0, 0xc25cff, 0xfaeaff, [0xffffff, 0xe2b0ff, 0xb04aff]),
  blood: pal(0x8a0410, 0xff3038, 0xffdccc, [0xffb090, 0xff4a3a, 0xc01020]),
  fire: pal(0xe02a04, 0xff8c1a, 0xfff0b8, [0xfff0b8, 0xffb040, 0xff5a10]), // the pyro (pyro.js): real flames, no light of heaven
  pale: pal(0xff4a24, 0xffd49a, 0xfffaf0, [0xffffff, 0xffe6b0, 0xff8a5a]), // act 3: red would vanish on the red floor
};
const rand = (a, b) => a + Math.random() * (b - a);
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };

// ---------------------------------------------------------------- the shaders
const VERT = /* glsl */`
varying vec3 vP; varying vec2 vUv; varying float vF;
void main() {
  vP = position; vUv = uv;
  vec3 n = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z) + vec3(0.0, 0.0, 1e-4));
  vF = abs(n.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const HEAD = /* glsl */`
uniform float uT, uK, uGrow, uWhite, uR;
uniform vec3 uDeep, uMid, uCore;
varying vec3 vP; varying vec2 vUv; varying float vF;
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { return n3(p) * 0.55 + n3(p * 2.1 + 7.0) * 0.3 + n3(p * 4.3 + 3.0) * 0.15; }
vec3 ramp(float h) { vec3 c = mix(uDeep, uMid, smoothstep(0.05, 0.55, h)); return mix(c, uCore, smoothstep(0.45, 0.95, h + uWhite * 0.2)); }
`;
// a dying fire is eaten away by its own noise instead of fading like glass: `e` lifts the threshold as uK falls
const FRAG = {
  // a standing column (cylinder, y 0..1)
  column: `void main() {
    float y = vP.y, e = (1.0 - min(uK, 1.0)) * 0.42;
    vec3 q = vec3(vP.x * 1.6, y * 3.2 - uT * 3.4, vP.z * 1.6);
    if (y > uGrow + 0.25 || vF < 0.04) discard; // nothing burns there: save the noise
    float n = fbm(q + n3(q * 0.7 + 11.0) * 1.3);
    float front = smoothstep(uGrow + 0.02, uGrow - 0.28, y + (n - 0.5) * 0.45);
    float lick = smoothstep(0.26 + y * 0.32 + e, 0.72 + y * 0.2 + e, n + (1.0 - y) * 0.22);
    float heat = lick * front * pow(vF, 1.35) * smoothstep(0.0, 0.05, y + n * 0.03);
    gl_FragColor = vec4(ramp(heat) * heat * uK, 1.0);
  }`,
  // fire running outwards over the floor (plane -1..1, uGrow = how far)
  ring: `void main() {
    float r = length(vP.xz), e = (1.0 - min(uK, 1.0)) * 0.3; if (r > min(1.0, uGrow + 0.2)) discard; vec2 d = vP.xz / max(r, 1e-3);
    float n = fbm(vec3(d * 3.2, r * 2.6 - uT * 2.8)), w = (r - uGrow + (n - 0.5) * 0.16);
    float rim = exp(-w * w * (w > 0.0 ? 420.0 : 60.0)) * smoothstep(0.2 + e, 0.62 + e, n + 0.12);
    float inside = smoothstep(uGrow, uGrow * 0.3, r) * smoothstep(0.42 + e, 0.85 + e, n) * 0.5;
    float a = (rim + inside) * smoothstep(1.0, 0.86, r);
    gl_FragColor = vec4(ramp(a) * a * uK, 1.0);
  }`,
  // a strike along a line, seen from above (plane, uv.y along it, uR = length / width)
  line: `void main() {
    float s = abs(vUv.x - 0.5) * 2.0, y = vUv.y * uR, e = 1.0 - min(uK, 1.0);
    float n = fbm(vec3(s * 1.6, y * 1.5 - uT * 5.0, uT * 1.2));
    float core = exp(-s * s * (18.0 + e * 60.0)), body = smoothstep(1.0, 0.25, s + (n - 0.5) * 1.1 + e * 0.5) * smoothstep(0.3, 0.75, n + 0.15);
    float run = smoothstep(uGrow + 0.01, uGrow - 0.06, vUv.y + (n - 0.5) * 0.04) * smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
    float a = (core * 1.1 + body * 0.6) * run;
    gl_FragColor = vec4(ramp(a) * a * uK, 1.0);
  }`,
  // the fire standing on that line (plane, uv.y up)
  curtain: `void main() {
    float y = vUv.y, x = vUv.x * uR, e = (1.0 - min(uK, 1.0)) * 0.5;
    float n = fbm(vec3(x * 1.4, y * 1.8 - uT * 3.2, uT * 0.8));
    float heat = smoothstep(0.32 + y * 0.6 + e, 0.72 + y * 0.45 + e, n + 0.24) * smoothstep(uGrow + 0.01, uGrow - 0.05, vUv.x) * smoothstep(0.0, 0.02, vUv.x) * smoothstep(1.0, 0.97, vUv.x) * smoothstep(0.0, 0.06, y);
    gl_FragColor = vec4(ramp(heat) * heat * uK * 0.8, 1.0);
  }`,
  // sound: rings of a scream that travel through a cone (circle sector, radius 1)
  song: `void main() {
    float r = length(vP.xz); if (r > uGrow + 0.05 || r < uGrow - 0.7) discard;
    float n = fbm(vec3(vP.xz * 5.0, uT * 2.0)); float edge = smoothstep(uR, uR - 0.16, abs(atan(vP.z, vP.x)));
    float w = r + (n - 0.5) * 0.05, bands = pow(0.5 + 0.5 * sin((w - uGrow) * 62.0), 5.0);
    float env = smoothstep(uGrow + 0.01, uGrow - 0.03, w) * smoothstep(uGrow - 0.62, uGrow - 0.02, w);
    float a = env * edge * (bands * 0.85 + 0.12 + 0.35 * smoothstep(uGrow - 0.06, uGrow, w)) * smoothstep(1.0, 0.9, r) * smoothstep(0.03, 0.12, r);
    gl_FragColor = vec4(ramp(a) * a * uK, 1.0);
  }`,
  // a tear in flight: a bright bead with a torn tail (plane, uv.y 1 = head)
  tear: `void main() {
    vec2 h = vec2((vUv.x - 0.5) * 2.0, (vUv.y - 0.78) * 3.4);
    float d = length(h), k = clamp((0.8 - vUv.y) / 0.8, 0.0, 1.0);
    float n = fbm(vec3(vUv.x * 5.0, vUv.y * 4.0 + uT * 5.0, uR));
    float tail = vUv.y < 0.8 ? smoothstep(0.75 * (1.0 - k) + 0.02, 0.0, abs(vUv.x - 0.5) * 2.0 + (n - 0.5) * 0.7 * k) * (1.0 - k) * smoothstep(0.15, 0.6, n + 0.35 * (1.0 - k)) : 0.0;
    float a = exp(-d * d * 3.2) + tail * 0.75;
    gl_FragColor = vec4(ramp(a * 0.85) * a * uK, 1.0);
  }`,
};
export const FIRE_HEAD = HEAD.replace('uniform float uT, uK, uGrow, uWhite, uR;', ''), FIRE_COLUMN = FRAG.column; // pyro.js gives every jet its own values
export function fireMat(kind, p = PAL.holy) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uGrow: { value: 0 }, uWhite: { value: 0 }, uR: { value: 1 }, uDeep: { value: p.deep }, uMid: { value: p.mid }, uCore: { value: p.core } },
    vertexShader: VERT, fragmentShader: HEAD + FRAG[kind], transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}
// the geometry is shared, only the material belongs to an effect
const FLAT = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), TUBE = new THREE.CylinderGeometry(1.15, 1, 1, 40, 1, true).translate(0, 0.5, 0);
const STRIP = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, 0.5); // z 0..1, uv.y along +z
const WALL = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0).rotateY(-Math.PI / 2); // z 0..1, uv.x along it, up
const mesh = (geo, kind, p, order) => { const m = new THREE.Mesh(geo, fireMat(kind, p)); m.userData.own = true; m.frustumCulled = false; m.renderOrder = order; return m; };

// ---------------------------------------------------------------- a flame of heaven: a column that flares up
export function makeColumn(at, p = PAL.holy) {
  const g = new THREE.Group(), outer = mesh(TUBE, 'column', p, 4), inner = mesh(TUBE, 'column', p, 5), ring = mesh(FLAT, 'ring', p, 1);
  g.add(outer, inner, ring); ring.position.y = 0.07;
  g.position.set(at.x, 0, at.z); G.levelGroup.add(g);
  return { g, outer, inner, ring };
}
// t its clock, k how bright, grow how high (0..1), r its radius, h its height, ring how far the fire runs over the floor
export function drawColumn(c, t, k, grow, r, h, ring, white = 0) {
  c.g.visible = k > 0.004; if (!c.g.visible) return;
  c.outer.scale.set(r, h, r); c.inner.scale.set(r * 0.62, h * 0.86, r * 0.62); c.ring.scale.set(7, 1, 7);
  [[c.outer, 0.9, grow], [c.inner, 1.25, grow], [c.ring, 1.1, ring]].forEach(([m, f, gr], i) => { const u = m.material.uniforms; u.uT.value = t + i * 3.7; u.uK.value = k * f; u.uGrow.value = gr; u.uWhite.value = white; });
}

// ---------------------------------------------------------------- one-shot effects
const live = [];
function add(o, dur, upd) { G.levelGroup.add(o); const f = { o, t: 0, dur, upd }; upd(0, 0); live.push(f); return f; }
function free(o) { o.removeFromParent(); o.traverse((x) => { if (x.userData.own) x.material.dispose(); if (x.userData.ownGeo) x.geometry.dispose(); }); }
export function updateArchonFx(dt) {
  tears.forEach((m) => { m.uniforms.uT.value += dt; });
  for (let i = live.length - 1; i >= 0; i--) { const f = live[i]; f.t += dt; if (f.t >= f.dur || !f.o.parent) { free(f.o); live.splice(i, 1); } else f.upd(f.t, f.t / f.dur); }
}
export function clearArchonFx() { for (const f of live) free(f.o); live.length = 0; }
const setU = (m, t, k, grow, r) => { const u = m.material.uniforms; u.uT.value = t; u.uK.value = k; u.uGrow.value = grow; if (r !== undefined) u.uR.value = r; };

/** Fire that runs outwards over the floor to radius r. */
export function burnRing(x, z, r, p = PAL.holy, dur = 0.7, strength = 1.2) {
  const m = mesh(FLAT, 'ring', p, 1), s = Math.random() * 20; m.position.set(x, 0.07, z); m.scale.set(r * 1.12, 1, r * 1.12);
  add(m, dur, (t, k) => setU(m, s + t, strength * (1 - k) ** 1.2, 0.08 + 0.82 * (1 - (1 - k) ** 2.4)));
}
/** A column that strikes and burns out: the Judgement. */
export function pillar(x, z, r, h, p = PAL.holy, dur = 1.1) {
  const c = makeColumn({ x, z }, p); add(c.g, dur, (t, k) => drawColumn(c, t, 1.3 * (t < 0.08 ? t / 0.08 : (1 - k) ** 1.6), 0.3 + 0.95 * sm(t / 0.14), r, h, (r * 1.7 / 7) * sm(t / 0.4), 0.5));
}
/** A strike along a line: light that runs down it and fire that stands on it for a moment. */
export function beam(x, z, angle, len, width, p = PAL.holy, dur = 0.75) {
  const g = new THREE.Group(), flat = mesh(STRIP, 'line', p, 2), wall = mesh(WALL, 'curtain', p, 3), s = Math.random() * 20;
  flat.scale.set(width * 1.5, 1, len); flat.position.y = 0.08; wall.scale.set(1, 1.5 + width * 0.5, len);
  g.add(flat, wall); g.position.set(x, 0, z); g.rotation.y = angle;
  add(g, dur, (t, k) => { const run = 0.15 + 1.05 * sm(t / 0.1), f = 1.5 * (1 - k) ** 1.5; setU(flat, s + t, f, run, len / width); setU(wall, s + t, f, run, len / 1.6); });
  for (let i = 0; i <= Math.ceil(len / 1.6); i++) { // sparks thrown up, embers and a little smoke that stay
    const q = i * 1.6 + rand(-0.4, 0.4), px = x + Math.sin(angle) * q, pz = z + Math.cos(angle) * q;
    spawnParticles(px, 0.2, pz, 2, p.spark, { tex: 'spark', speed: 3, up: 6, grav: 12, life: 0.5, size: 0.08, spread: width * 0.6 });
    spawnParticles(px, 0.2, pz, 1, p.spark, { tex: 'ember', speed: 0.6, up: 2, grav: -1, life: 1.2, size: 0.07, spread: width });
    if (i % 3 === 0) spawnParticles(px, 0.2, pz, 1, [0x4a404a, 0x6a5a60], { tex: 'smoke', speed: 0.6, up: 0.8, life: 1.1, size: 0.4, spread: width, alpha: 0.35 });
  }
}
/** The Hymn: rings of sound that travel through a cone. */
export function songCone(x, z, r, half, angle, p = PAL.choir) {
  const geo = new THREE.CircleGeometry(1, 36, -half, half * 2).rotateX(-Math.PI / 2), g = new THREE.Group(), lo = mesh(geo, 'song', p, 2), hi = mesh(geo, 'song', p, 3);
  lo.position.y = 0.08; hi.position.y = 1.5; lo.scale.set(r, 1, r); hi.scale.set(r * 0.97, 1, r * 0.97);
  lo.userData.ownGeo = true;
  g.add(lo, hi); g.position.set(x, 0, z); g.rotation.y = angle - Math.PI / 2;
  add(g, 0.95, (t, k) => { const f = (1 - k) ** 1.1; setU(lo, t, 2.4 * f, 0.1 + 1.5 * k, half); setU(hi, t + 3, 1.3 * f, 0.05 + 1.5 * k, half); });
  for (let i = 0; i < 26; i++) { const a = angle + rand(-half, half), d = rand(0.6, r * 0.8); spawnParticles(x + Math.sin(a) * d, rand(0.4, 1.8), z + Math.cos(a) * d, 1, p.spark, { tex: i % 4 ? 'mote' : 'star', speed: 9, dir: Math.PI / 2 - a, cone: 0.12, up: 0.4, grav: 0, drag: 2.2, life: 0.9, size: 0.09 }); }
}
/** What leaves him with a volley: a breath of fire on the floor and sparks. */
export function muzzle(x, z, y, p, r = 2.4) {
  burnRing(x, z, r, p, 0.45, 1);
  spawnParticles(x, y, z, 1, p.spark[1], { tex: 'flare', speed: 0, up: 0, life: 0.3, size: 0.9, spread: 0 });
  spawnParticles(x, y, z, 14, p.spark, { tex: 'spark', speed: 6, up: 1.5, grav: 4, life: 0.45, size: 0.08 });
}
/** A blade feather strikes. */
export function featherHit(x, z, p) {
  burnRing(x, z, 2, p, 0.6, 1.8); pillar(x, z, 0.35, 3.2, p, 0.4);
  spawnParticles(x, 0.3, z, 9, [0xf4eee2, 0xd6d0c6, 0xffffff], { tex: 'mote', speed: 2.6, up: 3, grav: 2, drag: 1.6, life: 1.2, size: 0.1, spread: 0.8 });
  spawnParticles(x, 0.2, z, 7, p.spark, { tex: 'spark', speed: 5, up: 4, grav: 11, life: 0.4, size: 0.08 });
  spawnParticles(x, 0.15, z, 3, [0x6a5e66, 0x8a7e86], { tex: 'smoke', speed: 1.8, up: 0.5, life: 0.9, size: 0.38, spread: 0.6, alpha: 0.4 });
}
/** The wake of a charge or a lunge, called every frame of it. */
export function wake(x, z, y, p, dir) {
  spawnParticles(x, y, z, 1, [0x2a1a30, 0x4a3a48], { tex: 'smoke', speed: 0.8, up: 0.5, life: 0.8, size: 0.6, spread: 0.9, alpha: 0.45 });
  spawnParticles(x, y, z, 3, p.spark, { tex: 'ember', speed: 2, dir: -Math.PI / 2 - dir, cone: 0.9, up: 1, grav: -0.4, drag: 1, life: 0.8, size: 0.09, spread: 0.9 });
  spawnParticles(x, y, z, 1, p.mid.getHex(), { tex: 'soft', speed: 0.3, up: 0, grav: 0, life: 0.3, size: 0.7, spread: 0.3, alpha: 0.5 });
}
/** Something comes out of the floor or the dark. */
export function rupture(x, z, r, p) {
  burnRing(x, z, r, p, 0.6);
  spawnParticles(x, 0.2, z, 12, [0x2a1a20, 0x4a3038, 0x181014], { tex: 'shard', speed: 4.5, up: 5, life: 0.8, size: 0.1, spread: r * 0.5 });
  spawnParticles(x, 0.3, z, 12, p.spark, { tex: 'ember', speed: 2.4, up: 4, grav: -0.6, life: 1.1, size: 0.09, spread: r * 0.6 });
  spawnParticles(x, 0.2, z, 6, [0x241a22, 0x3a2c34], { tex: 'smoke', speed: 2.2, up: 0.8, life: 1.3, size: 0.55, spread: r * 0.6 });
}

// ---------------------------------------------------------------- his tears: a dark bead in a torn flame
const tears = new Map();
const TAIL = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0, -0.28); // head at the bead, tail behind (-z)
/** The flame around a boss shot of radius r, flying towards +z of its group. One material per palette for all of them. */
export function tearFlame(p, r) {
  if (!tears.has(p)) { const m = fireMat('tear', p); m.uniforms.uK.value = 1.15; tears.set(p, m); }
  const m = new THREE.Mesh(TAIL, tears.get(p)); m.scale.set(r * 4.6, 1, r * 9); m.renderOrder = 3; m.frustumCulled = false;
  return m;
}

// a cold pool of light on the floor: soft inside, with a faint rim, because the rim is where the light counts
let poolTex = null;
export function lightPool(r, color = 0xbcd4ff) {
  if (!poolTex) {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256;
    const q = g.createRadialGradient(128, 128, 0, 128, 128, 127);
    q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.45, 'rgba(255,255,255,.62)'); q.addColorStop(0.85, 'rgba(255,255,255,.26)');
    q.addColorStop(0.94, 'rgba(255,255,255,.34)'); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, 256, 256);
    poolTex = new THREE.CanvasTexture(c); poolTex.userData = { shared: true };
  }
  const m = new THREE.Mesh(FLAT, new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.scale.setScalar(r); return m;
}

/** Draws every kind of fire once, unseen, as the level loads: the graphics card compiles them there and not mid-fight. */
export function warmArchonFx(parent) {
  for (const k in FRAG) { const m = mesh(FLAT, k, PAL.holy, 0); m.scale.setScalar(1e-4); m.onAfterRender = () => { m.onAfterRender = () => {}; m.visible = false; }; parent.add(m); }
}
