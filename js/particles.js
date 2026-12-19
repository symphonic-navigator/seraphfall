// Seraphfall — textured particles.
// Camera-facing sprites from one procedurally painted atlas (no image files), drawn as three instanced
// layers: 'solid' (alpha-tested chunks and droplets, write depth, no sorting needed), 'soft' (alpha-blended
// smoke and motes) and 'add' (additive glows, sparks, embers, flares, runes).
// Sparks and droplets stretch along their screen-space velocity, smoke billows and slows, embers flicker.
//
// API: spawnParticles(x, y, z, n, color | [colors], opts). opts:
//   tex      'shard' | 'drop' | 'smoke' | 'mote' | 'soft' | 'spark' | 'ember' | 'star' | 'rune' | 'flare'
//            (left out: glow → 'spark', floaty (grav <= 0) → 'mote', otherwise 'shard', so old calls upgrade)
//   speed, up, grav, life, size, spread, dir + cone  as before
//   drag     velocity damping per second (smoke defaults to 2.5)
//   grow     size factor reached at the end of life (smoke 2.6, rune 1.8, default 1)
//   spin     max spin speed in rad/s
//   alpha    peak opacity (default 1, smoke 0.55)
//   stretch  how much speed lengthens the sprite (sparks 0.05, drops 0.035)
import * as THREE from 'three';

const MAXP = 1600;
const CELL = 128, COLS = 4, ROWS = 3;
// atlas frames
const F = { soft: 0, spark: 1, smoke: 2, shard: 3, ember: 4, star: 5, drop: 6, rune: 7, flare: 8, smoke2: 9, shard2: 10, mote: 11 };
// per-kind defaults
const KIND = {
  shard: { frame: [F.shard, F.shard2], layer: 0, spin: 9, bounce: true },
  drop: { frame: [F.drop], layer: 0, stretch: 0.035, bounce: false, splat: true },
  smoke: { frame: [F.smoke, F.smoke2], layer: 1, grow: 2.6, drag: 2.5, alpha: 0.55, spin: 1.2, fadeIn: 0.15, grav: -0.6 },
  mote: { frame: [F.mote], layer: 1, alpha: 0.95, spin: 0 },
  soft: { frame: [F.soft], layer: 2, spin: 0 },
  spark: { frame: [F.spark], layer: 2, stretch: 0.05, bounce: true },
  ember: { frame: [F.ember], layer: 2, flicker: true, drag: 0.6 },
  star: { frame: [F.star], layer: 2, spin: 3 },
  rune: { frame: [F.rune], layer: 2, spin: 1.6, grow: 1.8, fadeIn: 0.2, grav: 0 },
  flare: { frame: [F.flare], layer: 2, spin: 0.5, grow: 1.6, fadeIn: 0.05, grav: 0 },
};

let atlas = null;
const layers = [];
const P = [];
const col = new THREE.Color();

// ------------------------------------------------------------- atlas painting
function noise2(seed) { // cheap value noise on a 16x16 lattice, smooth-interpolated
  const g = 16, v = new Float32Array((g + 1) * (g + 1));
  let s = seed;
  for (let i = 0; i < v.length; i++) { s = (s * 16807) % 2147483647; v[i] = s / 2147483647; }
  for (let i = 0; i <= g; i++) { v[i * (g + 1) + g] = v[i * (g + 1)]; v[g * (g + 1) + i] = v[i]; }
  return (x, y) => { // x, y in 0..1
    const fx = x * g, fy = y * g, ix = Math.floor(fx) % g, iy = Math.floor(fy) % g, tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = v[iy * (g + 1) + ix], b = v[iy * (g + 1) + ix + 1], c = v[(iy + 1) * (g + 1) + ix], d = v[(iy + 1) * (g + 1) + ix + 1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(n, x, y) { return (n(x, y) * 0.5 + n((x * 2) % 1, (y * 2) % 1) * 0.3 + n((x * 4) % 1, (y * 4) % 1) * 0.2); }

// paint one cell pixel by pixel: f(u, v) -> [r, g, b, a] with u, v in -1..1
function pixels(ctx, frame, f) {
  const img = ctx.createImageData(CELL, CELL), d = img.data;
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    const u = (x + 0.5) / CELL * 2 - 1, v = (y + 0.5) / CELL * 2 - 1, c = f(u, v), i = (y * CELL + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.max(0, Math.min(255, c[3]));
  }
  ctx.putImageData(img, (frame % COLS) * CELL, Math.floor(frame / COLS) * CELL);
}
const sat = (x) => Math.max(0, Math.min(1, x));

function paintAtlas() {
  const cv = document.createElement('canvas');
  cv.width = CELL * COLS; cv.height = CELL * ROWS;
  const ctx = cv.getContext('2d');
  // soft: gaussian glow with a hot core
  pixels(ctx, F.soft, (u, v) => { const r = Math.hypot(u, v); const a = Math.exp(-r * r * 5) * 0.85 + Math.exp(-r * r * 40) * 0.15; return [255, 255, 255, a * 255 * sat((1 - r) * 6)]; });
  // spark: a streak, long along u, white-hot core
  pixels(ctx, F.spark, (u, v) => { const a = Math.exp(-v * v * 90) * Math.pow(sat(1 - Math.abs(u)), 1.4) + Math.exp(-(u * u * 6 + v * v * 30)) * 0.5; return [255, 255, 255, sat(a) * 255]; });
  // smoke: two noisy puffs
  for (const [fr, seed] of [[F.smoke, 7], [F.smoke2, 91]]) {
    const n = noise2(seed);
    pixels(ctx, fr, (u, v) => {
      const r = Math.hypot(u, v), k = fbm(n, (u * 0.5 + 0.5), (v * 0.5 + 0.5));
      const a = sat(1 - r * (1.05 + (0.5 - k) * 0.9)) ** 1.6 * (0.55 + k * 0.6);
      const shade = 200 + 55 * sat(0.6 - v * 0.6 + (k - 0.5)); // lit from above
      return [shade, shade, shade, a * 255];
    });
  }
  // shards: irregular faceted chunks, lit from the top left, dark rim
  for (const [fr, seed, sides] of [[F.shard, 3, 5], [F.shard2, 17, 6]]) {
    let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const R = Array.from({ length: sides }, () => 0.62 + rnd() * 0.33), off = rnd() * 6.28;
    const rad = (a) => { const t = ((a - off) / (Math.PI * 2) * sides % sides + sides) % sides, i = Math.floor(t), fr2 = t - i; return R[i] * (1 - fr2) + R[(i + 1) % sides] * fr2; };
    pixels(ctx, fr, (u, v) => {
      const a = Math.atan2(v, u), r = Math.hypot(u, v), edge = rad(a);
      if (r > edge) return [0, 0, 0, 0];
      const facet = Math.floor(((a - off) / (Math.PI * 2) * sides % sides + sides) % sides);
      const fa = off + (facet + 0.5) / sides * Math.PI * 2;
      const light = 0.55 + 0.45 * (-Math.cos(fa) * 0.7 - Math.sin(fa) * 0.7) * (r / edge) + (1 - r / edge) * 0.25;
      const rim = r / edge > 0.86 ? 0.45 : 1;
      const c = 255 * sat(light) * rim;
      return [c, c, c, 255];
    });
  }
  // ember: a hot dot with a wide, faint halo
  pixels(ctx, F.ember, (u, v) => { const r = Math.hypot(u, v); const a = Math.exp(-r * r * 30) + Math.exp(-r * r * 5) * 0.35; return [255, 255, 255, sat(a) * 255 * sat((1 - r) * 5)]; });
  // star: four-point twinkle
  pixels(ctx, F.star, (u, v) => {
    const r = Math.hypot(u, v), ax = Math.exp(-Math.abs(u) * 26) * sat(1 - Math.abs(v)) + Math.exp(-Math.abs(v) * 26) * sat(1 - Math.abs(u));
    const dg = (Math.exp(-Math.abs(u - v) * 30) + Math.exp(-Math.abs(u + v) * 30)) * sat(1 - r * 1.6) * 0.35;
    return [255, 255, 255, sat(ax + dg + Math.exp(-r * r * 30)) * 255];
  });
  // drop: a round, glossy droplet (stretched along its velocity in the shader)
  pixels(ctx, F.drop, (u, v) => {
    const r = Math.hypot(u, v * 1.05);
    if (r > 0.8) return [0, 0, 0, 0];
    const hl = Math.exp(-((u + 0.28) ** 2 + (v + 0.3) ** 2) * 30) * 0.9, body = 0.55 + 0.45 * sat(1 - r / 0.8) - (v > 0 ? v * 0.25 : 0);
    const c = 255 * sat(body + hl);
    return [c, c, c, 255];
  });
  // rune: a sigil ring with tick marks and an inner triangle
  pixels(ctx, F.rune, (u, v) => {
    const r = Math.hypot(u, v), a = Math.atan2(v, u);
    const ring = Math.exp(-((r - 0.78) ** 2) * 900) + Math.exp(-((r - 0.6) ** 2) * 1400) * 0.8;
    const ticks = (Math.abs(Math.sin(a * 12)) > 0.93 && r > 0.6 && r < 0.78) ? 0.9 : 0;
    let tri = 0; // inner triangle edges
    for (let k = 0; k < 3; k++) { const t = k * 2.094 + Math.PI / 2; tri = Math.max(tri, Math.exp(-((u * Math.cos(t) + v * Math.sin(t) + 0.3) ** 2) * 1200) * (r < 0.6 ? 1 : 0)); }
    const glow = Math.exp(-((r - 0.7) ** 2) * 40) * 0.25;
    return [255, 255, 255, sat(ring + ticks + tri * 0.85 + glow) * 255];
  });
  // flare: a bright burst with soft rays
  pixels(ctx, F.flare, (u, v) => {
    const r = Math.hypot(u, v), a = Math.atan2(v, u);
    const rays = (0.5 + 0.5 * Math.cos(a * 8)) ** 6 * Math.exp(-r * 3) * 0.7 + (0.5 + 0.5 * Math.cos(a * 5 + 1)) ** 10 * Math.exp(-r * 2.2) * 0.4;
    return [255, 255, 255, sat(Math.exp(-r * r * 7) + rays) * 255 * sat((1 - r) * 4)];
  });
  // mote: a soft disc with a clear body (works with dark colours too, unlike additive glows)
  pixels(ctx, F.mote, (u, v) => { const r = Math.hypot(u, v); return [255, 255, 255, sat(1 - r) ** 1.5 * 255]; });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  return t;
}

// ------------------------------------------------------------- shader
const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec4 iCol;   // rgb, alpha
attribute vec4 iMisc;  // size, rotation, frame, stretch
attribute vec3 iVel;
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  vec2 q = position.xy;
  float size = iMisc.x;
  vec2 off;
  if (iMisc.w > 0.0) { // stretch along the screen-space velocity
    vec2 v = (viewMatrix * vec4(iVel, 0.0)).xy;
    float l = length(v);
    vec2 d = l > 1e-4 ? v / l : vec2(1.0, 0.0);
    off = d * q.x * size * (1.0 + l * iMisc.w * 10.0) + vec2(-d.y, d.x) * q.y * size;
  } else {
    float c = cos(iMisc.y), s = sin(iMisc.y);
    off = vec2(c * q.x - s * q.y, s * q.x + c * q.y) * size;
  }
  mvPosition.xy += off;
  gl_Position = projectionMatrix * mvPosition;
  float fr = iMisc.z;
  vec2 cell = vec2(mod(fr, ${COLS}.0), floor(fr / ${COLS}.0));
  vec2 uv2 = uv * 0.98 + 0.01;
  vUv = vec2((cell.x + uv2.x) / ${COLS}.0, 1.0 - (cell.y + 1.0 - uv2.y) / ${ROWS}.0);
  vCol = iCol;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform sampler2D map;
uniform float uAlphaTest;
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(vCol.rgb * t.rgb, vCol.a * t.a);
  if (uAlphaTest > 0.0) { if (t.a < uAlphaTest) discard; gl_FragColor.a = vCol.a; }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function makeLayer(scene, kind) {
  const base = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
  const A = { iPos: mk(3), iCol: mk(4), iMisc: mk(4), iVel: mk(3) };
  for (const k in A) g.setAttribute(k, A[k]);
  g.instanceCount = 0;
  const solid = kind === 0, add = kind === 2;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, uAlphaTest: { value: solid ? 0.5 : 0 } }]),
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: !solid, depthWrite: solid, fog: !add,
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  m.uniforms.map.value = atlas;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = solid ? 0 : add ? 3 : 2;
  scene.add(mesh);
  return { mesh, g, A, n: 0 };
}

export function initParticles(scene) {
  atlas = paintAtlas();
  for (let k = 0; k < 3; k++) layers.push(makeLayer(scene, k));
}

export function spawnParticles(x, y, z, n, color, o = {}) {
  const grav = o.grav ?? 9;
  const kindName = o.tex ?? (o.glow ? 'spark' : grav <= 0 ? 'mote' : 'shard');
  const K = KIND[kindName] ?? KIND.shard;
  for (let i = 0; i < n && P.length < MAXP; i++) {
    // o.dir + o.cone: throw the particles mostly one way (angle a maps to (cos a, sin a) on x/z)
    const a = o.dir !== undefined ? o.dir + (Math.random() - 0.5) * 2 * (o.cone ?? 0.6) : Math.random() * Math.PI * 2, sp = (o.speed ?? 4) * (0.4 + Math.random() * 0.8);
    const life = (o.life ?? 0.6) * (0.6 + Math.random() * 0.6), spin = o.spin ?? K.spin ?? 0;
    const spread = o.spread ?? 0.3;
    P.push({
      x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * spread, z: z + (Math.random() - 0.5) * spread,
      vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: (o.up ?? 3) * (0.5 + Math.random()),
      life, max: life, size: (o.size ?? 0.14) * (0.6 + Math.random() * 0.8) * (K.layer === 0 ? 1.5 : 2.2),
      grav: o.grav ?? K.grav ?? 9, drag: o.drag ?? K.drag ?? 0, grow: o.grow ?? K.grow ?? 1, fadeIn: K.fadeIn ?? 0,
      alpha: o.alpha ?? K.alpha ?? 1, stretch: o.stretch ?? K.stretch ?? 0, flicker: !!K.flicker, bounce: K.bounce ?? false,
      rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 2 * spin,
      frame: K.frame[Math.floor(Math.random() * K.frame.length)], layer: K.layer,
      color: Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color,
    });
  }
}

export function updateParticles(dt) {
  if (!layers.length) return;
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i];
    p.life -= dt;
    if (p.life <= 0) { P[i] = P[P.length - 1]; P.pop(); continue; }
    if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy *= k; }
    p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
    if (p.y < 0.05) {
      p.y = 0.05;
      if (p.bounce) { p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; p.spin *= 0.5; } else { p.vy = 0; p.vx *= 0.2; p.vz *= 0.2; }
    }
  }
  for (const L of layers) L.n = 0;
  for (const p of P) {
    const L = layers[p.layer], j = L.n++, A = L.A;
    const t = 1 - p.life / p.max; // 0 → 1 over life
    let s = p.size * (1 + (p.grow - 1) * t), al = p.alpha;
    if (p.grow > 1) al *= Math.min(1, p.fadeIn > 0 ? t / p.fadeIn : 1) * (1 - t) * (1 - t) * 1.2; // billow: fade in, then out
    else { s *= Math.min(1, (p.life / p.max) * 2); if (p.fadeIn > 0) al *= Math.min(1, t / p.fadeIn); }
    if (p.flicker) al *= 0.65 + 0.35 * Math.sin(p.life * 40 + p.rot * 10);
    col.set(p.color);
    const a3 = j * 3, a4 = j * 4, ps = A.iPos.array, cs = A.iCol.array, ms = A.iMisc.array, vs = A.iVel.array;
    ps[a3] = p.x; ps[a3 + 1] = p.y; ps[a3 + 2] = p.z;
    cs[a4] = col.r; cs[a4 + 1] = col.g; cs[a4 + 2] = col.b; cs[a4 + 3] = Math.min(1, al);
    ms[a4] = s; ms[a4 + 1] = p.rot; ms[a4 + 2] = p.frame; ms[a4 + 3] = p.stretch;
    vs[a3] = p.vx; vs[a3 + 1] = p.vy; vs[a3 + 2] = p.vz;
  }
  for (const L of layers) {
    L.g.instanceCount = L.n;
    for (const k in L.A) { L.A[k].needsUpdate = true; L.A[k].clearUpdateRanges?.(); L.A[k].addUpdateRange?.(0, L.n * L.A[k].itemSize); }
  }
}

export function clearParticles() { P.length = 0; }
export const particleCount = () => P.length;

// ------------------------------------------------------------- composed effects
// Short-hands for the recurring looks, so spells and deaths read the same everywhere.
export const FX = {
  /** A magic impact: flash, flare, sparks, embers, a rune and a breath of smoke. */
  blast(x, y, z, colors, scale = 1) {
    const c = Array.isArray(colors) ? colors : [colors];
    spawnParticles(x, y, z, 1, 0xffffff, { tex: 'flare', speed: 0, up: 0, life: 0.35, size: 0.55 * scale, spread: 0 });
    spawnParticles(x, y, z, 2, c[0], { tex: 'soft', speed: 0.3, up: 0, grav: 0, life: 0.45, size: 0.7 * scale, spread: 0.1 });
    spawnParticles(x, y, z, Math.round(18 * scale), [...c, 0xffffff], { tex: 'spark', speed: 7 * scale, up: 3, grav: 6, life: 0.45, size: 0.09 });
    spawnParticles(x, y, z, Math.round(10 * scale), c, { tex: 'ember', speed: 2.5 * scale, up: 2.5, grav: -0.8, life: 1.0, size: 0.07, spread: 0.6 * scale });
    spawnParticles(x, 0.06, z, 1, c[0], { tex: 'rune', speed: 0, up: 0, life: 0.6, size: 0.6 * scale, spread: 0, alpha: 0.8 });
    spawnParticles(x, y, z, Math.round(5 * scale), [0x3a3048, 0x5a5068], { tex: 'smoke', speed: 1.4 * scale, up: 0.8, life: 1.1, size: 0.28 * scale, spread: 0.5 * scale });
  },
  /** Rising holy/healing light around a point. */
  rise(x, z, colors, n = 20, r = 0.9) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, d = Math.random() * r;
      spawnParticles(x + Math.sin(a) * d, 0.1 + Math.random() * 0.4, z + Math.cos(a) * d, 1, colors, { tex: Math.random() < 0.35 ? 'star' : 'ember', speed: 0.2, up: 3, grav: -1.5, drag: 0.8, life: 1.2, size: 0.14, spread: 0 });
    }
  },
  /** Thin trail behind a projectile: a soft glow plus the odd ember. */
  trail(x, y, z, color, size = 0.2) {
    spawnParticles(x, y, z, 1, color, { tex: 'soft', speed: 0.2, up: 0.1, grav: 0, life: 0.3, size, spread: 0.05, alpha: 0.8 });
    if (Math.random() < 0.5) spawnParticles(x, y, z, 1, [color, 0xffffff], { tex: 'ember', speed: 0.5, up: 0.4, grav: -0.5, life: 0.4, size: 0.05, spread: 0.15 });
  },
  /** Dust kicked up from the floor. */
  dust(x, z, n = 6, color = [0x8a7a68, 0x6a5a48], scale = 1) {
    spawnParticles(x, 0.15, z, n, color, { tex: 'smoke', speed: 1.6 * scale, up: 0.6, life: 0.9, size: 0.22 * scale, spread: 0.4 * scale, alpha: 0.4 });
  },
};
