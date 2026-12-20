// Seraphfall — animated, biome-themed portals (ADR 0020).
//
// A portal is a swirling vortex (one shared shader, coloured per theme) inside a themed 3D frame,
// with a soft additive halo, a pulsing ground rune, a coloured point light and its own particles:
//
//   forest  The Moonless Wood     green vortex in a ring of bark, wreathed in leaves; leaves and fireflies drift
//   roots   The Root Hollows      earthy ochre vortex in a ring of clay and stones bound by roots; crumbs of earth fall
//   cellar  The Cellars           cold arcane blue in an arch of old masonry; motes and runes rise
//   hell    The Burning Deep      an inferno in a ring of obsidian and lava, crowned with fire; embers fly
//   heaven  The Shattered Heavens radiant gold framed by two slowly beating angel wings; stars and feathers fall
//
// makeBiomePortal(biome) picks the theme from the biome (depth 2's 'roots' variant gets its own).
// The town portal takes the theme of the depth it leads back to (town.js themeTownPortal), so both
// ends of the trip look alike. Animation runs through decor userData.anim (main.js calls it each frame).
import * as THREE from 'three';
import { G } from './state.js';
import { toonC, GEO, spawnParticles } from './gfx.js';
import { makeFire } from './fire.js';
import { CAM_YAW } from './input.js';

// deep (outer swirl) -> mid -> bright (core and rim). light = the portal's point light (lighting.js kinds).
export const PORTAL_THEMES = {
  forest: { deep: 0x04220e, mid: 0x2fd86a, bright: 0xd8ffb0, halo: 0x3aff7a, spin: 0.9, arms: 3, twist: 5.0,
    particles: [0x9aff7a, 0x4ad86a, 0xe8ffb0] },
  roots:  { deep: 0x1e0e04, mid: 0xb8763a, bright: 0xffe2b0, halo: 0xd88a3a, spin: 0.55, arms: 2, twist: 3.5,
    particles: [0xd8a060, 0x8a5a30, 0xffd8a0] },
  cellar: { deep: 0x040a2a, mid: 0x3a7aff, bright: 0xd8ecff, halo: 0x4a8aff, spin: 1.0, arms: 4, twist: 6.0,
    particles: [0x6ab8ff, 0xffffff, 0xb8e0ff] },
  hell:   { deep: 0x2a0200, mid: 0xff3a08, bright: 0xffd880, halo: 0xff4a10, spin: 1.6, arms: 5, twist: 7.5,
    particles: [0xff5a10, 0xffa030, 0xffe08a] },
  heaven: { deep: 0xc89a48, mid: 0xffe6a0, bright: 0xffffff, halo: 0xffe08a, spin: 0.7, arms: 3, twist: 4.0,
    particles: [0xffffff, 0xffe8a0, 0xffd060] },
};

export const PORTAL = {
  rx: 1.0, ry: 1.45,   // vortex radii (an upright oval)
  cy: 1.6,            // height of the vortex centre
  emit: 14,           // particles per second near the hero
  near: 14,           // only portals this close to the hero emit
};

// line-of-sight test from lighting.js, handed in by main.js (importing it here would close an import cycle via dungeon.js)
let sightAt = () => true;
export function setPortalSight(fn) { sightAt = fn; }

/** Theme key of a biome: 'forest' | 'roots' | 'cellar' | 'hell' | 'heaven'. */
export function portalTheme(biome) {
  if (!biome) return 'cellar';
  if (biome.variant === 'roots') return 'roots';
  return PORTAL_THEMES[biome.id] ? biome.id : 'cellar';
}
/** The theme's particle colours (for opening/channel effects). */
export const portalColors = (biome) => PORTAL_THEMES[portalTheme(biome)].particles;

// ---------------------------------------------------------------- vortex shader
const uTime = { value: 0 };

const VERT = /* glsl */`
  varying vec2 vUv;
  varying vec2 vWorldXZ;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const VIS = /* glsl */`
  uniform sampler2D uVisMap;
  uniform vec2 uVisSize;
  uniform float uVisOn, uVisMem;
  float visAt(vec2 xz) {
    if (uVisOn < 0.5) return 1.0;
    vec2 v = texture2D(uVisMap, (xz + 0.5) / uVisSize).rg;
    return mix(v.g * uVisMem, 1.0, v.r);
  }
`;
const FRAG = /* glsl */`
  uniform float uTime, uSpin, uArms, uTwist, uSeed;
  uniform vec3 uDeep, uMid, uBright;
  varying vec2 vUv;
  varying vec2 vWorldXZ;
  ${VIS}
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.07 + 13.3; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float t = uTime + uSeed;
    // the inside turns faster than the rim: a whirl that pulls towards the centre
    float ang = t * uSpin + (1.0 - r) * uTwist;
    float c = cos(ang), s = sin(ang);
    vec2 q = mat2(c, -s, s, c) * p;
    float n = fbm(q * 2.6 + vec2(0.0, t * 0.15));
    // logarithmic spiral arms streaming inwards
    float a = atan(p.y, p.x);
    float arms = 0.5 + 0.5 * sin(a * uArms + log(r + 0.04) * 5.5 + t * 3.2 + n * 3.0);
    float v = mix(n, arms, 0.5);
    float core = exp(-r * r * 9.0) * (0.75 + 0.25 * sin(t * 3.7));
    float rim = smoothstep(0.72, 0.97, r) * (0.55 + 0.45 * n);
    vec3 col = mix(uDeep, uMid, smoothstep(0.25, 0.85, v));
    col = mix(col, uBright, clamp(core * 1.2 + rim * 0.85 + pow(v, 5.0) * 0.7, 0.0, 1.0));
    float alpha = smoothstep(1.0, 0.93, r) * (0.82 + 0.18 * v);
    float vis = visAt(vWorldXZ);
    gl_FragColor = vec4(col * (0.35 + 0.65 * vis), alpha * smoothstep(0.0, 0.15, vis));
  }
`;
// a soft additive glow behind the vortex and on the floor in front of it
const GLOW_FRAG = /* glsl */`
  uniform float uTime, uSeed;
  uniform vec3 uMid;
  uniform float uK;
  varying vec2 vUv;
  varying vec2 vWorldXZ;
  ${VIS}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float pulse = 0.85 + 0.15 * sin((uTime + uSeed) * 2.3);
    float a = exp(-r * r * 3.2) * smoothstep(1.0, 0.7, r) * pulse;
    gl_FragColor = vec4(uMid * a * uK * visAt(vWorldXZ), 1.0);
  }
`;

const mats = new Map();
function vortexMat(key) {
  const k = `v:${key}`;
  if (mats.has(k)) return mats.get(k);
  const th = PORTAL_THEMES[key];
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime, uSeed: { value: Math.random() * 50 }, uSpin: { value: th.spin }, uArms: { value: th.arms }, uTwist: { value: th.twist },
      uDeep: { value: new THREE.Color(th.deep) }, uMid: { value: new THREE.Color(th.mid) }, uBright: { value: new THREE.Color(th.bright) },
      // filled with the shared visibility map by lighting.js' Material.prototype.onBeforeCompile
      uVisMap: { value: null }, uVisSize: { value: new THREE.Vector2(1, 1) }, uVisOn: { value: 0 }, uVisMem: { value: 0.3 },
    },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  mats.set(k, m);
  return m;
}
function glowMat(key, k = 1) {
  const id = `g:${key}:${k}`;
  if (mats.has(id)) return mats.get(id);
  const th = PORTAL_THEMES[key];
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime, uSeed: { value: Math.random() * 50 }, uMid: { value: new THREE.Color(th.halo) }, uK: { value: k },
      uVisMap: { value: null }, uVisSize: { value: new THREE.Vector2(1, 1) }, uVisOn: { value: 0 }, uVisMem: { value: 0.3 },
    },
    vertexShader: VERT, fragmentShader: GLOW_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  mats.set(id, m);
  return m;
}

// ---------------------------------------------------------------- shared geometry
const DISC = new THREE.PlaneGeometry(2, 2);
const FLOOR_GLOW = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
const FRAME = new THREE.TorusGeometry(1, 0.11, 8, 48);
const RUNE = new THREE.RingGeometry(0.82, 1, 6, 1).rotateX(-Math.PI / 2);
// a leaf / feather: pointed teardrop along +y, base at the origin
function bladeShape(w, l, tip = 0.55) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(w, l * tip * 0.6, 0, l);
  s.quadraticCurveTo(-w, l * tip * 0.6, 0, 0);
  return new THREE.ShapeGeometry(s, 4);
}
const LEAF = bladeShape(0.11, 0.32);
const FEATHER = bladeShape(0.24, 1, 0.6);
const STONE = new THREE.DodecahedronGeometry(1, 0);
const BLOCK = new THREE.BoxGeometry(1, 1, 1);
const SPIKE = new THREE.ConeGeometry(1, 1, 5);

const ell = (a, s = 1) => [Math.cos(a) * PORTAL.rx * s, PORTAL.cy + Math.sin(a) * PORTAL.ry * s];
const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; return m; };
const dbl = (color, emissive = 0, ei = 0) => {
  const m = toonC(color, emissive, ei).clone(); m.side = THREE.DoubleSide; return m;
};

// ---------------------------------------------------------------- frames
function ringFrame(g, color, emissive = 0, ei = 0, thick = 1) {
  const ring = mesh(FRAME, toonC(color, emissive, ei));
  ring.scale.set(PORTAL.rx * 1.04, PORTAL.ry * 1.04, thick); ring.position.y = PORTAL.cy;
  g.add(ring);
  return ring;
}

function forestFrame(g, sway) {
  ringFrame(g, 0x4a3420);
  const greens = [0x2e6a34, 0x3a8a3e, 0x24502a, 0x5aa040].map((c) => dbl(c));
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, [x, y] = ell(a, 1.04 + Math.random() * 0.1);
    const leaf = mesh(LEAF, greens[i % greens.length], false);
    leaf.position.set(x, y, (Math.random() - 0.5) * 0.25);
    leaf.rotation.z = a - Math.PI / 2 + (Math.random() - 0.5) * 1.4;
    leaf.rotation.y = (Math.random() - 0.5) * 1.2;
    leaf.scale.setScalar(0.8 + Math.random() * 0.7);
    g.add(leaf); sway.push(leaf);
  }
  // leafy clumps and a few pale blossoms
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, [x, y] = ell(a, 1.06);
    const c = mesh(GEO.sphereLo, toonC(i % 2 ? 0x2e6a34 : 0x3a7a3a)); c.scale.set(0.2, 0.17, 0.2); c.position.set(x, y, 0); g.add(c);
  }
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2, [x, y] = ell(a, 1.1);
    const f = mesh(GEO.sphereLo, toonC(0xe8f0c0, 0x9affc8, 0.6), false); f.scale.setScalar(0.06); f.position.set(x, y, 0.12); g.add(f);
  }
  // hanging vines from the top
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 2 + (i - 1.5) * 0.35, [x, y] = ell(a, 1.02), len = 0.5 + Math.random() * 0.5;
    const v = mesh(GEO.cyl, toonC(0x2e5a2a), false); v.scale.set(0.025, len, 0.025); v.position.set(x, y - len / 2, 0.08); g.add(v);
    const l = mesh(LEAF, greens[i % 4], false); l.position.set(x, y - len, 0.08); l.rotation.z = Math.PI; l.scale.setScalar(0.7); g.add(l); sway.push(l);
  }
  // roots at the feet
  for (const s of [-1, 1]) {
    const r = mesh(GEO.cone, toonC(0x4a3420)); r.scale.set(0.22, 0.7, 0.22); r.position.set(s * 0.75, 0.25, 0); r.rotation.z = s * 0.9; g.add(r);
  }
}

function rootsFrame(g) {
  ringFrame(g, 0x7a4e2e, 0, 0, 1.6);
  const clays = [0x8a5a36, 0xa06a3e, 0x6a4428, 0xb88050];
  // chunky clay stones packed around the oval
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2 + Math.random() * 0.1, [x, y] = ell(a, 1.08);
    const s = mesh(STONE, toonC(clays[i % clays.length]));
    const k = 0.13 + Math.random() * 0.09; s.scale.set(k * 1.3, k, k);
    s.position.set(x, Math.max(0.1, y), (Math.random() - 0.5) * 0.15); s.rotation.set(Math.random() * 3, Math.random() * 3, a);
    g.add(s);
  }
  // roots winding around the ring
  for (let k = 0; k < 3; k++) {
    const pts = [], a0 = Math.random() * Math.PI * 2, span = 2.4 + Math.random() * 1.5;
    for (let i = 0; i <= 16; i++) {
      const a = a0 + span * i / 16, [x, y] = ell(a, 1.04 + Math.sin(i * 1.3 + k) * 0.05);
      pts.push(new THREE.Vector3(x, y, Math.sin(i * 1.1 + k * 2) * 0.16));
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.045 - k * 0.008, 5, false);
    g.add(mesh(tube, toonC(0x4a2e1a)));
  }
  // little glowing cave mushrooms (the hollows' own light)
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i - 1.5) * 0.5, [x, y] = ell(a, 1.12);
    const cap = mesh(GEO.sphereLo, toonC(0x6affd8, 0x6affd8, 0.8), false); cap.scale.set(0.08, 0.04, 0.08); cap.position.set(x, Math.max(0.12, y) + 0.08, 0.15); g.add(cap);
  }
}

function cellarFrame(g) {
  // an arch of old masonry: voussoirs set around the oval, a heavier keystone at the top
  const stones = [0x7a7068, 0x6a625c, 0x8a8078];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, [x, y] = ell(a, 1.12);
    const key = i === 4;
    const b = mesh(BLOCK, toonC(key ? 0x9a8e84 : stones[i % 3]));
    b.scale.set(key ? 0.36 : 0.3, key ? 0.42 : 0.26, 0.32);
    b.position.set(x, y, 0); b.rotation.z = a - Math.PI / 2;
    if (y > 0.05) g.add(b);
  }
  // glowing runes cut into the stones
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2, [x, y] = ell(a, 1.12);
    if (y < 0.2) continue;
    const r = mesh(GEO.box, toonC(0x6ab8ff, 0x6ab8ff, 1.2), false); r.scale.set(0.05, 0.12, 0.02); r.position.set(x, y, 0.17); r.rotation.z = a; g.add(r);
  }
}

function hellFrame(g) {
  ringFrame(g, 0x1a0a08, 0xff3a08, 0.35, 1.8);
  // lava seams on the ring
  const seam = mesh(new THREE.TorusGeometry(1, 0.03, 5, 48), toonC(0xff6a10, 0xff4a08, 1.4), false);
  seam.scale.set(PORTAL.rx * 1.04, PORTAL.ry * 1.04, 1); seam.position.set(0, PORTAL.cy, 0.12); g.add(seam);
  // obsidian spikes pointing outwards
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.13, [x, y] = ell(a, 1.12);
    if (y < 0.25) continue;
    const s = mesh(SPIKE, toonC(0x140806)); const len = 0.35 + (i % 3) * 0.12;
    s.scale.set(0.09, len, 0.09); s.position.set(x + Math.cos(a) * len * 0.4, y + Math.sin(a) * len * 0.4, 0); s.rotation.z = a - Math.PI / 2;
    g.add(s);
  }
  // iron chains: one sagging across the top, two hanging down the sides
  const iron = toonC(0x3a3230), LINK = new THREE.TorusGeometry(0.05, 0.016, 4, 8);
  const chain = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts), n = Math.ceil(curve.getLength() / 0.075);
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n), tg = curve.getTangentAt(i / n);
      const l = mesh(LINK, iron, false); l.position.copy(p);
      l.rotation.z = Math.atan2(tg.y, tg.x); l.rotation.x = i % 2 ? Math.PI / 2 : 0;
      g.add(l);
    }
  };
  const [lx, ly] = ell(Math.PI * 0.78, 1.0), [rx, ry] = ell(Math.PI * 0.22, 1.0);
  chain([new THREE.Vector3(lx, ly, 0.16), new THREE.Vector3(0, PORTAL.cy + PORTAL.ry * 0.55, 0.2), new THREE.Vector3(rx, ry, 0.16)]);
  for (const s of [-1, 1]) {
    const [x, y] = ell(s < 0 ? Math.PI * 0.85 : Math.PI * 0.15, 1.02);
    chain([new THREE.Vector3(x, y, 0.16), new THREE.Vector3(x - s * 0.05, y - 0.4, 0.2), new THREE.Vector3(x - s * 0.02, y - 0.75, 0.18)]);
  }
  // a crown of fire on the upper half
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.15 + 0.7 * i / 4), [x, y] = ell(a, 1.05);
    const f = makeFire(0.16, 0.55, 'hell'); f.position.set(x, y + 0.25, 0.05); g.add(f);
  }
}

function heavenFrame(g, wings) {
  ringFrame(g, 0xffd860, 0xffc040, 0.45, 1.3);
  const halo = mesh(new THREE.TorusGeometry(1, 0.025, 5, 48), toonC(0xffffff, 0xfff0c0, 1.0), false);
  halo.scale.set(PORTAL.rx * 1.18, PORTAL.ry * 1.16, 1); halo.position.y = PORTAL.cy; g.add(halo);
  const white = dbl(0xfdfbf4), cream = dbl(0xf0e6cc), gold = dbl(0xffe7a0, 0xffd060, 0.25);
  for (const side of [-1, 1]) {
    // the wing pivots at its shoulder on the ring; feathers fan outwards and up in three rows
    const w = new THREE.Group();
    w.position.set(side * PORTAL.rx * 0.9, PORTAL.cy + 0.35, -0.08);
    const rows = [[1.45, 11, white, 0.0], [1.0, 9, cream, 0.05], [0.6, 7, gold, 0.1]];
    for (const [len, n, mat, z] of rows) {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const f = mesh(FEATHER, mat, false);
        // from pointing up-and-out (top) to sweeping down (bottom); primaries longest at the middle
        f.rotation.z = side * -(0.2 + t * 1.25);
        f.scale.set(1, len * (0.75 + 0.35 * Math.sin(t * Math.PI)), 1);
        f.position.set(side * t * 0.12, -t * 0.25, z);
        w.add(f);
      }
    }
    w.userData.side = side;
    g.add(w); wings.push(w);
  }
}

// ---------------------------------------------------------------- the portal
/**
 * An animated portal for a biome (decor: put it in built.decor, main.js runs userData.anim).
 * @param {object} biome  a BIOMES entry (or biomeFor(L))
 * @param {{scale?: number}} o
 */
export function makeBiomePortal(biome, o = {}) {
  const key = portalTheme(biome), th = PORTAL_THEMES[key];
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  // glow behind, the vortex, a glow on the floor in front
  const halo = mesh(DISC, glowMat(key, 0.55), false); halo.scale.set(PORTAL.rx * 1.9, PORTAL.ry * 1.75, 1); halo.position.set(0, PORTAL.cy, -0.12); halo.renderOrder = 1; body.add(halo);
  const disc = mesh(DISC, vortexMat(key), false); disc.scale.set(PORTAL.rx, PORTAL.ry, 1); disc.position.y = PORTAL.cy; disc.renderOrder = 2; body.add(disc);
  const pool = mesh(FLOOR_GLOW, glowMat(key, 0.7), false); pool.scale.set(1.8, 1, 1.4); pool.position.set(0, 0.04, 0.25); body.add(pool);
  // the pulsing ground rune (main.js pulses userData.glow, so it gets its own material)
  const rune = mesh(RUNE, new THREE.MeshBasicMaterial({ color: th.mid, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }), false);
  rune.scale.setScalar(1.35); rune.position.y = 0.03; g.add(rune);

  const sway = [], wings = [];
  if (key === 'forest') forestFrame(body, sway);
  else if (key === 'roots') rootsFrame(body);
  else if (key === 'hell') hellFrame(body);
  else if (key === 'heaven') heavenFrame(body, wings);
  else cellarFrame(body);
  for (const s of sway) s.userData.rz = s.rotation.z;

  // the vortex faces the camera; the rune turns on the floor
  body.rotation.y = CAM_YAW;
  g.scale.setScalar(o.scale ?? 1);

  // a point for lighting.js to hang the portal's coloured light on
  const anchor = new THREE.Object3D(); anchor.position.set(0, PORTAL.cy * 0.7, 0.4); body.add(anchor);
  g.userData.flame = anchor; g.userData.lightKind = `portal_${key}`;
  g.userData.glow = rune; g.userData.portal = key;

  let last = -1;
  const _p = new THREE.Vector3();
  g.userData.anim = (t) => {
    uTime.value = t;
    const dt = last < 0 ? 0 : Math.min(0.1, t - last); last = t;
    rune.rotation.y = t * 0.35;
    for (const s of sway) s.rotation.z = s.userData.rz + Math.sin(t * 1.6 + s.position.x * 3 + s.position.y * 2) * 0.12;
    for (const w of wings) {
      const beat = Math.sin(t * 1.4);
      w.rotation.y = w.userData.side * (0.2 + beat * 0.18);   // sweep back and forth
      w.rotation.z = w.userData.side * beat * -0.08;           // and lift a little
    }
    emit(g, key, th, dt, _p);
  };
  return g;
}

function emit(g, key, th, dt, _p) {
  const p = G.player;
  if (!dt || !p || !g.parent) return;
  g.getWorldPosition(_p);
  if (Math.abs(_p.x - p.pos.x) > PORTAL.near || Math.abs(_p.z - p.pos.z) > PORTAL.near) return;
  if (!G.map?.isTown && !sightAt(_p.x, _p.z)) return;
  let n = PORTAL.emit * dt;
  const s = g.scale.x;
  while (n > 0) {
    if (n < 1 && Math.random() > n) break;
    n -= 1;
    const a = Math.random() * Math.PI * 2;
    // a point on the vortex's rim, in world space (the body faces the camera)
    const ox = Math.cos(a) * PORTAL.rx * s, oy = PORTAL.cy * s + Math.sin(a) * PORTAL.ry * s;
    const x = _p.x + ox * Math.cos(CAM_YAW), z = _p.z - ox * Math.sin(CAM_YAW);
    const c = th.particles;
    if (key === 'forest') {
      if (Math.random() < 0.6) spawnParticles(x, oy, z, 1, [0x3a8a3e, 0x5aa040, 0x9ac040], { tex: 'shard', speed: 0.6, up: 0.4, grav: 0.8, drag: 1.5, life: 2.2, size: 0.07, spin: 4, spread: 0.2 });
      else spawnParticles(x, oy, z, 1, c, { tex: 'mote', speed: 0.5, up: 0.4, grav: -0.2, drag: 1, life: 1.8, size: 0.06, spread: 0.6 });
    } else if (key === 'roots') {
      if (Math.random() < 0.5) spawnParticles(x, oy, z, 1, [0x6a4428, 0x8a5a36], { tex: 'shard', speed: 0.3, up: 0.2, grav: 6, life: 0.9, size: 0.05, spread: 0.15 });
      else spawnParticles(x, oy, z, 1, c, { tex: 'mote', speed: 0.3, up: 0.6, grav: -0.3, drag: 1, life: 1.6, size: 0.05, spread: 0.4 });
    } else if (key === 'hell') {
      spawnParticles(x, oy, z, 1, c, { tex: 'ember', speed: 0.6, up: 2.2, grav: -1.2, drag: 0.4, life: 1.2, size: 0.07, spread: 0.3 });
      if (Math.random() < 0.15) spawnParticles(x, oy, z, 1, [0x2a1a18, 0x4a2a20], { tex: 'smoke', speed: 0.2, up: 1.0, life: 1.6, size: 0.25, spread: 0.2 });
    } else if (key === 'heaven') {
      if (Math.random() < 0.3) spawnParticles(x, oy + 0.3, z, 1, [0xffffff, 0xfff4dc], { tex: 'shard', speed: 0.4, up: 0.2, grav: 0.35, drag: 2, life: 3.0, size: 0.08, spin: 2, spread: 1.2 });
      else spawnParticles(x, oy, z, 1, c, { tex: Math.random() < 0.4 ? 'star' : 'mote', speed: 0.3, up: 0.3, grav: 0.15, drag: 1.2, life: 2.0, size: 0.08, spread: 0.5 });
    } else {
      spawnParticles(x, oy, z, 1, c, { tex: Math.random() < 0.2 ? 'rune' : 'mote', speed: 0.3, up: 1.0, grav: -0.6, drag: 1, life: 1.5, size: 0.07, spread: 0.3 });
    }
  }
}
