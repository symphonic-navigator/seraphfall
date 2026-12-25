// Seraphfall — the town's sky: a day-night cycle and changing weather (ADR 0039).
//
// The clock and the weather run whenever the game runs (town and dungeon), so every trip back to
// Emberhold finds the town at another hour and maybe under another sky. Only the town shows them:
//   time of day  keyframed hemisphere / sun / fog colours, a sun (and moon) that crosses the sky so the
//                shadows swing round, lanterns and the hero's light that matter at night and fade by day
//   weather      clear -> cloudy -> rain -> thunderstorm, blended over a few seconds: cloud cover dims the
//                sun and greys the light, cloud shadows drift over the plaza, rain streaks fall and splash,
//                lightning strikes outside the walls and thunder rolls in after it
// Everything is built once (one rain mesh, one bolt mesh, one cloud-shadow plane); per frame only buffers
// and uniforms change. The dungeon's light (lighting.js, ADR 0007) is untouched: weather.js only writes
// G.hemi / G.sun / G.plight / fog in town, and lighting.js reads G.flameK for the lanterns.
import * as THREE from 'three';
import { G } from './state.js';
import { spawnParticles } from './gfx.js';
import { setRainLevel, thunder } from './audio.js';

// ---------------------------------------------------------------- tuning
export const SKY = {
  dayLen: 420,      // seconds of play for a full day (midnight to midnight)
  start: 0.66,      // time of day a fresh game starts at: late afternoon, dusk follows soon
  // t: 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset. flame = lantern light, hero = the hero's own light,
  // day = blue sky in the backdrop, dusk = red-gold glow low on the horizon
  keys: [
    { t: 0.00, hemiSky: 0x9098e0, hemiGround: 0x181428, hemiI: 0.38, sun: 0x8aa4ff, sunI: 0.5, fog: 0x0b0e20, flame: 1, hero: 1, day: 0, dusk: 0 },
    { t: 0.19, hemiSky: 0x9098e0, hemiGround: 0x181428, hemiI: 0.38, sun: 0x8aa4ff, sunI: 0.5, fog: 0x0b0e20, flame: 1, hero: 1, day: 0, dusk: 0 },
    { t: 0.24, hemiSky: 0xc0a0d8, hemiGround: 0x2a2030, hemiI: 0.6, sun: 0xff9a70, sunI: 0.7, fog: 0x2a2040, flame: 0.85, hero: 0.9, day: 0.15, dusk: 0.8 },
    { t: 0.29, hemiSky: 0xffc8a8, hemiGround: 0x3a2c2c, hemiI: 1.1, sun: 0xffb070, sunI: 1.9, fog: 0x6a5058, flame: 0.4, hero: 0.55, day: 0.55, dusk: 1 },
    { t: 0.37, hemiSky: 0xe4ecff, hemiGround: 0x5a5440, hemiI: 1.6, sun: 0xfff4e0, sunI: 2.6, fog: 0x8aa0c0, flame: 0.1, hero: 0.2, day: 1, dusk: 0 },
    { t: 0.63, hemiSky: 0xe4ecff, hemiGround: 0x5a5440, hemiI: 1.6, sun: 0xfff4e0, sunI: 2.6, fog: 0x8aa0c0, flame: 0.1, hero: 0.2, day: 1, dusk: 0 },
    { t: 0.71, hemiSky: 0xffb898, hemiGround: 0x3a2428, hemiI: 1.1, sun: 0xff8a48, sunI: 1.9, fog: 0x6a4050, flame: 0.45, hero: 0.55, day: 0.5, dusk: 1 },
    { t: 0.77, hemiSky: 0xa898e0, hemiGround: 0x201a30, hemiI: 0.5, sun: 0xb08cff, sunI: 0.6, fog: 0x1c1838, flame: 0.95, hero: 0.95, day: 0.12, dusk: 0.5 },
    { t: 0.82, hemiSky: 0x9098e0, hemiGround: 0x181428, hemiI: 0.38, sun: 0x8aa4ff, sunI: 0.5, fog: 0x0b0e20, flame: 1, hero: 1, day: 0, dusk: 0 },
    { t: 1.00, hemiSky: 0x9098e0, hemiGround: 0x181428, hemiI: 0.38, sun: 0x8aa4ff, sunI: 0.5, fog: 0x0b0e20, flame: 1, hero: 1, day: 0, dusk: 0 },
  ],
  // w = how often the weather picks it, dur = seconds it lasts, cover = clouds (0-1), rain = rain strength (0-1),
  // bolts = seconds between lightning strikes
  weather: {
    clear:  { w: 42, dur: [70, 150], cover: 0,    rain: 0 },
    cloudy: { w: 26, dur: [50, 110], cover: 0.6,  rain: 0 },
    rain:   { w: 20, dur: [50, 100], cover: 0.85, rain: 0.6 },
    storm:  { w: 12, dur: [45, 80],  cover: 1,    rain: 1, bolts: [4, 12] },
  },
  firstWeather: 'clear', // the first visit is calm
  blend: 10,             // seconds a change of weather takes
  overcast: 0x8c94a4,    // light under a full cloud cover
  rainDrops: 1400,       // streaks at full rain
  rainBox: [40, 40, 16], // x/z extent around the camera target, fall height
  rainSpeed: 24, wind: -4.5, streak: 0.75,
  splashes: 40,          // splash puffs per second at full rain
  sunArc: { r: 15, h: 13, z: 4 }, // sun/moon path relative to the camera target
};
const KINDS = Object.keys(SKY.weather);

// ---------------------------------------------------------------- state
const S = {
  tod: SKY.start,
  kind: SKY.firstWeather, left: rnd(...SKY.weather[SKY.firstWeather].dur),
  cover: 0, rain: 0, boltT: 6,
  flash: 0, flashSeq: [], bolt: 0, thunderAt: -1, thunderDist: 0.5,
  t: 0,
};
// read by backdrop.js (sky colours, fog) and lighting.js (G.flameK)
export const skyState = { day: 0, dusk: 0, cover: 0, flash: 0, fog: new THREE.Color(0x0b0e20), active: false };

function rnd(a, b) { return a + Math.random() * (b - a); }
const _a = new THREE.Color(), _b = new THREE.Color();
const cur = { hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), sun: new THREE.Color(), fog: new THREE.Color(), hemiI: 0, sunI: 0, flame: 1, hero: 1, day: 0, dusk: 0 };

function sampleKeys(tod) {
  const K = SKY.keys;
  let i = 0; while (i < K.length - 2 && K[i + 1].t <= tod) i++;
  const a = K[i], b = K[i + 1], k = (tod - a.t) / Math.max(1e-6, b.t - a.t);
  const s = k * k * (3 - 2 * k);
  for (const c of ['hemiSky', 'hemiGround', 'sun', 'fog']) cur[c].copy(_a.setHex(a[c])).lerp(_b.setHex(b[c]), s);
  for (const n of ['hemiI', 'sunI', 'flame', 'hero', 'day', 'dusk']) cur[n] = a[n] + (b[n] - a[n]) * s;
}

// ---------------------------------------------------------------- meshes (built once)
let rain = null, bolt = null, clouds = null;
const BOLT_SEG = 16;

export function initWeather(scene) {
  // rain: one line segment per drop, positions rewritten every frame
  const n = SKY.rainDrops;
  const pos = new Float32Array(n * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.LineBasicMaterial({ color: 0xc8d8f4, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const mesh = new THREE.LineSegments(g, m);
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4;
  const drops = new Float32Array(n * 3); // x, y, z offsets from the camera target
  const [bx, bz, bh] = SKY.rainBox;
  for (let i = 0; i < n; i++) { drops[i * 3] = rnd(-bx / 2, bx / 2); drops[i * 3 + 1] = rnd(0, bh); drops[i * 3 + 2] = rnd(-bz / 2, bz / 2); }
  scene.add(mesh);
  rain = { mesh, g, pos, drops, splashAcc: 0 };

  // lightning: a camera-facing ribbon along a jagged path, plus one side branch
  const bv = new Float32Array((BOLT_SEG + 1) * 2 * 3 * 2);
  const idx = [];
  for (let part = 0; part < 2; part++) {
    const o = part * (BOLT_SEG + 1) * 2;
    for (let i = 0; i < BOLT_SEG; i++) { const a = o + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.BufferAttribute(bv, 3).setUsage(THREE.DynamicDrawUsage));
  bg.setIndex(idx);
  const bm = new THREE.MeshBasicMaterial({ color: 0xe8f0ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const bmesh = new THREE.Mesh(bg, bm);
  bmesh.frustumCulled = false; bmesh.visible = false; bmesh.renderOrder = 5;
  scene.add(bmesh);
  bolt = { mesh: bmesh, g: bg, v: bv, x: 0, z: 0, life: 0 };

  // cloud shadows: a ground-hugging plane that multiplies the floor by drifting noise
  const cm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.MultiplyBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uT: { value: 0 }, uAmt: { value: 0 }, uWind: { value: new THREE.Vector2(0.55, 0.22) } },
    vertexShader: `varying vec2 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec2 vW; uniform float uT, uAmt; uniform vec2 uWind;
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        vec2 p = vW * .045 - uWind * uT * .045;
        float c = n(p) * .55 + n(p * 2.1 + 7.) * .3 + n(p * 4.3 + 3.) * .15;
        float s = smoothstep(.48, .66, c) * uAmt;
        gl_FragColor = vec4(vec3(1. - s), 1.);
      }`,
  });
  const cmesh = new THREE.Mesh(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2), cm);
  cmesh.position.y = 0.035; cmesh.visible = false; cmesh.renderOrder = 1; cmesh.frustumCulled = false;
  scene.add(cmesh);
  clouds = { mesh: cmesh, m: cm };
}

// ---------------------------------------------------------------- weather changes
function pickWeather() {
  const W = SKY.weather;
  let total = 0; for (const k of KINDS) if (k !== S.kind) total += W[k].w;
  let r = Math.random() * total;
  for (const k of KINDS) { if (k === S.kind) continue; r -= W[k].w; if (r <= 0) return k; }
  return 'clear';
}
function setKind(k, dur) {
  S.kind = k; S.left = dur ?? rnd(...SKY.weather[k].dur);
  if (SKY.weather[k].bolts) S.boltT = Math.min(S.boltT, rnd(2, 5));
}

// a lightning strike: a few flickers, a bolt somewhere around the town and thunder after it (later the farther away)
function strike(near) {
  const tgt = G.sun?.target?.position;
  const cx = tgt ? tgt.x : 0, cz = tgt ? tgt.z : 0;
  const sheet = near === undefined ? Math.random() < 0.35 : !near; // sheet lightning: far away, no bolt in view
  S.flashSeq = sheet ? [[0, 0.45], [0.12, 0.25]] : [[0, 1], [0.09, 0.35], [0.17, 0.85], [0.33, 0.4]];
  S.flashT = 0;
  const dist = sheet ? rnd(0.7, 1) : rnd(0.15, 0.55);
  S.thunderAt = S.t + (sheet ? rnd(1.6, 3.2) : rnd(0.15, 0.9));
  S.thunderDist = dist;
  if (!sheet && bolt) {
    const a = Math.random() * Math.PI * 2, r = rnd(9, 16);
    buildBolt(cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.8);
  }
}
function buildBolt(x, z) {
  const cam = G.camera; if (!cam) return;
  cam.updateMatrixWorld();
  const e = cam.matrixWorld.elements, rx = e[0], ry = e[1], rz = e[2]; // camera right
  const v = bolt.v;
  const path = (o, x0, y0, z0, x1, y1, z1, w0, jit) => {
    let jx = 0, jz = 0;
    for (let i = 0; i <= BOLT_SEG; i++) {
      const k = i / BOLT_SEG;
      if (i > 0 && i < BOLT_SEG) { jx += rnd(-jit, jit); jz += rnd(-jit, jit); jx *= 0.8; jz *= 0.8; } else { jx = jz = 0; }
      const px = x0 + (x1 - x0) * k + jx, py = y0 + (y1 - y0) * k, pz = z0 + (z1 - z0) * k + jz;
      const w = w0 * (1 - k * 0.55);
      const a = (o + i * 2) * 3;
      v[a] = px - rx * w; v[a + 1] = py - ry * w; v[a + 2] = pz - rz * w;
      v[a + 3] = px + rx * w; v[a + 4] = py + ry * w; v[a + 5] = pz + rz * w;
    }
  };
  path(0, x + rnd(-3, 3), 26, z + rnd(-3, 3), x, 0, z, 0.16, 1.1);
  // the branch splits off a third of the way down and dies out in mid air
  const k = 0.35, bx = v[(Math.round(BOLT_SEG * k) * 2) * 3], by = v[(Math.round(BOLT_SEG * k) * 2) * 3 + 1], bz = v[(Math.round(BOLT_SEG * k) * 2) * 3 + 2];
  path(BOLT_SEG + 1, bx, by, bz, bx + rnd(-3.5, 3.5), by * 0.45, bz + rnd(-3, 3), 0.09, 1.2);
  bolt.g.attributes.position.needsUpdate = true;
  bolt.g.computeBoundingSphere();
  bolt.x = x; bolt.z = z; bolt.life = 0.42;
  // the strike lands: sparks and a flash on the ground
  spawnParticles(x, 0.3, z, 1, 0xe8f0ff, { tex: 'flare', speed: 0, up: 0, life: 0.45, size: 1.4, spread: 0 });
  spawnParticles(x, 0.2, z, 22, [0xffffff, 0xb8d0ff, 0x8ab0ff], { tex: 'spark', speed: 6, up: 4, grav: 9, life: 0.5, size: 0.09 });
  spawnParticles(x, 0.3, z, 6, [0x4a4a58, 0x6a6a78], { tex: 'smoke', speed: 1, up: 0.8, life: 1.6, size: 0.4, spread: 0.6 });
}

// ---------------------------------------------------------------- per frame
// main.js calls this every frame after updateVisuals and before the backdrop renders.
export function updateWeather(dt, playing) {
  const inTown = !!G.map?.isTown && !!G.hemi;
  if (playing) {
    S.t += dt;
    S.tod = (S.tod + dt / SKY.dayLen) % 1;
    S.left -= dt;
    if (S.left <= 0) setKind(pickWeather());
  }
  const W = SKY.weather[S.kind];
  const bk = Math.min(1, dt / SKY.blend * 3);
  S.cover += (W.cover - S.cover) * bk;
  S.rain += (W.rain - S.rain) * bk;
  // lightning only while the storm has really built up
  if (playing && W.bolts && S.cover > 0.85) {
    S.boltT -= dt;
    if (S.boltT <= 0) { S.boltT = rnd(...W.bolts); if (inTown) strike(); }
  }
  // flash envelope: a few sharp flickers
  let flash = 0;
  if (S.flashSeq.length) {
    S.flashT += dt;
    for (const [at, amp] of S.flashSeq) { const d = S.flashT - at; if (d >= 0) flash = Math.max(flash, amp * Math.exp(-d * 18)); }
    if (S.flashT > 1.2) S.flashSeq = [];
  }
  S.flash = flash;
  if (S.thunderAt >= 0 && S.t >= S.thunderAt) { S.thunderAt = -1; if (inTown) thunder(S.thunderDist); }

  skyState.active = inTown;
  if (!inTown) {
    G.flameK = 1;
    setRainLevel(0);
    if (rain) rain.mesh.visible = false;
    if (bolt) bolt.mesh.visible = false;
    if (clouds) clouds.mesh.visible = false;
    return;
  }

  // ---- light
  sampleKeys(S.tod);
  const cover = S.cover;
  const hemiI = cur.hemiI * (1 - 0.28 * cover) + flash * 2.4;
  const sunI = cur.sunI * (1 - 0.82 * cover) + flash * 1.2;
  _a.setHex(SKY.overcast).multiplyScalar(0.35 + 0.65 * cur.day);
  G.hemi.color.copy(cur.hemiSky).lerp(_a, cover * 0.6).lerp(_b.setHex(0xdfe8ff), Math.min(1, flash));
  G.hemi.groundColor.copy(cur.hemiGround).lerp(_a.multiplyScalar(0.4), cover * 0.4);
  G.hemi.intensity = hemiI;
  G.sun.color.copy(cur.sun).lerp(_b.setHex(0xc8d8ff), Math.min(1, flash));
  G.sun.intensity = sunI;
  // the sun climbs from the east and sets in the west; at night the moon takes the same path
  const arc = ((S.tod + 0.75) % 0.5) / 0.5 * Math.PI; // 0 at rise, PI at set
  const A = SKY.sunArc, tgt = G.sun.target.position;
  G.sun.position.set(tgt.x + Math.cos(arc) * A.r, tgt.y + 3 + Math.sin(arc) * A.h, tgt.z + A.z);
  G.flameK = Math.max(cur.flame, cover * (0.75 - 0.45 * cur.day)); // lanterns help under a dark sky
  G.plight.intensity = (G.biome?.plightI ?? 22) * Math.max(cur.hero, cover * (0.8 - 0.4 * cur.day));
  // fog / sky for backdrop.js
  skyState.fog.copy(cur.fog).lerp(_a.setHex(SKY.overcast).multiplyScalar(0.12 + 0.55 * cur.day), cover * 0.65).lerp(_b.setHex(0x8090b0), flash * 0.5);
  skyState.day = cur.day; skyState.dusk = cur.dusk * (1 - cover * 0.8); skyState.cover = cover; skyState.flash = flash;

  // ---- cloud shadows (strongest under broken cloud on a bright day)
  if (clouds) {
    const amt = cur.day * 0.42 * Math.min(1, 0.25 + cover * (1 - cover) * 3.2);
    clouds.mesh.visible = amt > 0.01;
    clouds.m.uniforms.uT.value = S.t;
    clouds.m.uniforms.uAmt.value = amt;
    clouds.mesh.position.x = tgt.x; clouds.mesh.position.z = tgt.z;
  }

  // ---- rain
  updateRain(dt, playing);
  setRainLevel(S.rain);

  // ---- bolt
  if (bolt) {
    bolt.life -= dt;
    bolt.mesh.visible = bolt.life > 0;
    bolt.mesh.material.opacity = bolt.life > 0 ? Math.min(1, flash * 1.6 + 0.15) : 0;
  }
}

function updateRain(dt, playing) {
  const k = S.rain;
  const n = Math.round(SKY.rainDrops * k);
  rain.mesh.visible = n > 4;
  if (!rain.mesh.visible) return;
  const tgt = G.sun.target.position;
  const [bx, bz, bh] = SKY.rainBox;
  const d = rain.drops, p = rain.pos;
  const vy = SKY.rainSpeed, vx = SKY.wind;
  const L = SKY.streak / vy; // streak length in seconds of fall
  const step = playing ? dt : 0;
  let splash = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    d[o] += vx * step; d[o + 1] -= vy * step;
    if (d[o + 1] < 0) {
      if (splash < 3 && Math.random() < 0.05) { spawnParticles(tgt.x + d[o], 0.05, tgt.z + d[o + 2], 2, [0xc8dcff, 0xe8f0ff], { tex: 'spark', speed: 1.1, up: 1.4, grav: 10, life: 0.22, size: 0.035 }); splash++; }
      d[o] = rnd(-bx / 2, bx / 2) - vx * 0.3; d[o + 1] += bh; d[o + 2] = rnd(-bz / 2, bz / 2);
    }
    if (d[o] < -bx / 2) d[o] += bx;
    const x = tgt.x + d[o], y = d[o + 1], z = tgt.z + d[o + 2];
    const a = i * 6;
    p[a] = x; p[a + 1] = y; p[a + 2] = z;
    p[a + 3] = x - vx * L; p[a + 4] = y + vy * L; p[a + 5] = z;
  }
  rain.g.setDrawRange(0, n * 2);
  rain.g.attributes.position.needsUpdate = true;
  rain.mesh.material.opacity = 0.4 + 0.4 * k + S.flash * 0.3;
  // a soft haze of spray across the ground
  rain.splashAcc += step * SKY.splashes * k;
  while (rain.splashAcc >= 1) {
    rain.splashAcc -= 1;
    spawnParticles(tgt.x + rnd(-14, 14), 0.04, tgt.z + rnd(-11, 11), 1, 0xd0e0ff, { tex: 'spark', speed: 0.9, up: 1.2, grav: 10, life: 0.2, size: 0.03 });
  }
}

// ---------------------------------------------------------------- debug / tests
export function skyInfo() {
  return { tod: +S.tod.toFixed(3), weather: S.kind, left: Math.round(S.left), cover: +S.cover.toFixed(2), rain: +S.rain.toFixed(2), flash: +S.flash.toFixed(2), active: skyState.active };
}
/** Set the time of day (0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset). */
export function setTimeOfDay(t) { S.tod = ((t % 1) + 1) % 1; }
/** Force a weather ('clear' | 'cloudy' | 'rain' | 'storm'); now = skip the blend. */
export function setWeather(kind, now = false) {
  if (!SKY.weather[kind]) return false;
  setKind(kind);
  if (now) { S.cover = SKY.weather[kind].cover; S.rain = SKY.weather[kind].rain; }
  return true;
}
export function forceStrike() { strike(true); }
export const weatherKinds = KINDS;
export const timeLabel = () => {
  const h = S.tod * 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
// the town has a song for the day and one for the night; they change shortly after sunrise and sunset (ADR 0125)
export const townTrack = () => (S.tod > 0.26 && S.tod < 0.76 ? 'town' : 'townnight');
export const currentWeather = () => S.kind;
