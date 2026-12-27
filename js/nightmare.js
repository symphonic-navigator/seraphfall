// What makes Nightmare a nightmare (ADR 0135). Looks and sounds only, no rule of the game changes:
//   the dream breathes   out of a fight the world loses its colours, in a fight they come back
//   the vignette         the edges close in slowly while a fight lasts and open again after it, like a breath let go
//   the fog              now and then it creeps ankle-deep through the halls, thinner while the hero fights
//   eyes                 in the dark, out of sight, pairs of eyes open, blink and close
//   statues              praying monks along the walls turn their heads once the hero has passed
//   whispers, footsteps  voices left and right; steps behind the hero that take one more when he stops
// Everything rests in the town, in the Lab and in the Archon's fight, which has a staging of its own. Red ground
// warnings stay clear: the colour grade spares them (grade.js), the fog is drawn beneath them.
import * as THREE from 'three';
import { G } from './state.js';
import { RUN, LEVELUP } from './data.js';
import { W, H, T } from './dungeon.js';
import { CAM_YAW } from './input.js';
import { getModel } from './assets.js';
import { gradeU } from './grade.js';
import { sightAt, poolLights, visUniforms } from './lighting.js';
import { loadDread, playAround, duckMusic, voiceBusy } from './audio.js';

export const NIGHTMARE = {
  tier: 1,
  drain: { max: 0.88, out: 4.5, back: 0.7 },          // share of colour lost; seconds to lose it and to get it back
  vig: { max: 0.74, close: 4.5, open: 1.6, hold: 0.8, near: 11, blow: 3 }, // darkness at the edges; seconds to close and open; how long a lull it bears; see clash()
  breath: { sec: 7, drain: 0.07, vig: 0.08 },         // both swell gently
  fog: {
    max: 0.85, fight: 0.4,                            // thickest; share left in a fight
    first: [6, 18], wait: [35, 80], stay: [25, 45], rise: 9, fall: 12,
    y: [0.1, 0.24, 0.4], size: 46,
    colour: { forest: 0x9fb4b0, cellar: 0xa3aec4, hell: 0x9a8f93, heaven: 0xb9b3d6 },
  },
  eyes: { pairs: 5, first: [8, 16], wait: [16, 40], group: [1, 3], near: 5.2, far: 12, flee: 4.4, stay: [2.2, 5], dark: 0.03 },
  statues: { min: 3, max: 6, near: 5.5, far: 13, size: 1.75, turn: 1.0, reach: 1.3, neck: [0.825, 0.865], quiet: 9 },
  whisper: { first: [25, 45], wait: [45, 100], gain: 1.5, n: 8, duck: 0.5 },
  steps: { first: [30, 60], wait: [50, 110], walk: 1.2, pace: 0.47, last: 0.62, gain: 0.9, max: 16 },
};
const N = NIGHTMARE, params = new URLSearchParams(location.search);
const MODES = ['auto', 'on', 'off'], NAMES = { auto: 'by difficulty', on: 'always', off: 'off' };
let mode = MODES.includes(params.get('nightmare')) ? params.get('nightmare') : 'auto';
export const nightmareLabel = () => NAMES[mode];
export function stepNightmare() { mode = MODES[(MODES.indexOf(mode) + 1) % 3]; }
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const rnd = ([a, b]) => a + Math.random() * (b - a);
export const cl = (v) => Math.max(0, Math.min(1, v)), smooth = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
export const pickOne = (a) => a[Math.floor(Math.random() * a.length)];

// ---------------------------------------------------------------- state
const S = { on: false, t: 0, drain: 0, vig: 0, lull: 9, still: 9, built: null };
let scene;
// the modes in which the picture belongs to the depth; in every other one the effects are gone at once
export const LEVEL_MODES = new Set(['play', 'transition', 'inv', 'pause', 'levelup', 'dead', 'codex', 'debug', 'tools', 'altar', 'trial']);
export const archonsTurn = () => !!(G.map?.isBoss && (G.bossActive || G.boss?.dead));

// Fighting in earnest: an awake foe in sight and close, or blows given or taken a moment ago while one is still around.
// G.inCombat alone also counts foes that are awake behind a wall or on their way, and the edges must not close for those.
export function clash() {
  const p = G.player, V = N.vig, r = LEVELUP.range;
  const blow = Math.min(G.time - (p.lastHitT ?? -99), G.time - (p.lastHurtT ?? -99)) < V.blow;
  return G.enemies.some((e) => {
    if (!e.active || e.dead) return false;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    return d < r && (blow || (d < V.near && sightAt(e.pos.x, e.pos.z) > 0.3));
  });
}

export function initNightmare(s) { scene = s; buildFog(); buildEyes(); }

export function updateNightmare(dt) {
  const here = !!(G.player && G.map && G.built) && LEVEL_MODES.has(G.mode) && !G.lab;
  const on = here && !G.map.isTown && (mode === 'on' || (mode === 'auto' && RUN.tier === N.tier && !G.judged));
  if (!on) {
    if (S.on) { S.on = false; S.drain = S.vig = 0; fog.k = 0; fogMesh.visible = false; hideEyes(true); }
    gradeU.uDrain.value = gradeU.uVig.value = 0;
    return;
  }
  if (!S.on || S.built !== G.built) arrive();
  S.on = true;
  if (G.mode !== 'play') return; // menus: the picture holds its breath
  S.t += dt;
  const quiet = archonsTurn(), fight = !!G.inCombat && !quiet;
  S.lull = fight ? 0 : S.lull + dt;
  const blows = fight && clash(); S.still = blows ? 0 : S.still + dt;

  // colours and edges
  S.drain = cl(S.drain + (fight || quiet ? -dt / N.drain.back : dt / N.drain.out));
  S.vig = cl(S.vig + (blows ? dt / N.vig.close : quiet || S.still > N.vig.hold ? -dt / N.vig.open : 0));
  const b = still ? 0 : Math.sin(S.t * Math.PI * 2 / N.breath.sec);
  gradeU.uDrain.value = smooth(S.drain) * (N.drain.max + b * N.breath.drain);
  gradeU.uVig.value = smooth(S.vig) * (N.vig.max + b * N.breath.vig);

  updateFog(dt, fight, quiet);
  updateEyes(dt, fight || quiet);
  updateStatues(dt, quiet);
  updateSounds(dt, fight || quiet);
}

// a depth (or the way back from town): its statues stand, its clocks start
function arrive() {
  const fresh = S.built !== G.built;
  S.built = G.built; S.drain = 0; S.vig = 0; S.lull = S.still = 9;
  fog.k = 0; fog.phase = 'wait'; fog.t = rnd(N.fog.first);
  eyes.t = rnd(N.eyes.first); hideEyes(true);
  snd.whisper = rnd(N.whisper.first); snd.steps = rnd(N.steps.first); snd.walk = null; snd.moving = 0; snd.last = null;
  if (fresh) { placeStatues(); loadDread(); }
}

// ---------------------------------------------------------------- fog
const fog = { k: 0, phase: 'wait', t: 10 };
let fogMesh, openTex;
function noiseTexture() { // two channels of soft noise that tile
  const n = 128, d = new Uint8Array(n * n * 4);
  const grid = (c) => { const a = Array.from({ length: c * c }, () => Math.random()); return (x, y) => { const X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), at = (i, j) => a[((j + c) % c) * c + ((i + c) % c)]; return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v; }; };
  for (let ch = 0; ch < 2; ch++) {
    const oct = [4, 8, 16, 32].map((c) => [c, grid(c)]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0, k = 0.5; for (const [c, g] of oct) { s += k * g(x / n * c, y / n * c); k /= 2; }
      d[(y * n + x) * 4 + ch] = s / 0.9375 * 255;
    }
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
function buildFog() {
  openTex = new THREE.DataTexture(new Uint8Array(W * H), W, H, THREE.RedFormat); openTex.magFilter = openTex.minFilter = THREE.LinearFilter; openTex.unpackAlignment = 1;
  const s = N.fog.size / 2, pos = [], lay = [], idx = [];
  N.fog.y.forEach((y, i) => { pos.push(-s, y, -s, -s, y, s, s, y, s, s, y, -s); lay.push(i, i, i, i); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('layer', new THREE.Float32BufferAttribute(lay, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      tN: { value: noiseTexture() }, tOpen: { value: openTex }, uVisMap: visUniforms.uVisMap, uVisOn: visUniforms.uVisOn, uSize: { value: new THREE.Vector2(W, H) },
      uT: { value: 0 }, uAmt: { value: 0 }, uCol: { value: new THREE.Color() }, uHero: { value: new THREE.Vector3() },
      uL: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uLC: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
    },
    vertexShader: /* glsl */`
      attribute float layer; varying vec2 vW; varying float vL;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xz; vL = layer; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tN, tOpen, uVisMap; uniform vec2 uSize; uniform float uT, uAmt, uVisOn; uniform vec3 uCol, uHero;
      uniform vec4 uL[6]; uniform vec3 uLC[6];
      varying vec2 vW; varying float vL;
      void main() {
        vec2 cell = (vW + .5) / uSize;
        float a = uAmt * mix(1., texture2D(uVisMap, cell).r, uVisOn) * smoothstep(.5, .98, texture2D(tOpen, cell).r); // melts away towards the walls
        if (a < .004) discard;
        vec2 p = vW * .045 + vL * vec2(.37, .71);
        vec2 warp = (texture2D(tN, p * .6 + uT * vec2(.006, -.004)).rg - .5) * .4;
        float n = texture2D(tN, p + warp + uT * vec2(.013, .008) * (1. + vL * .5)).r;
        a *= smoothstep(.38 + vL * .04, .72, n) * (1. - vL * .18);
        if (a < .004) discard;
        // it has no light of its own: the hero's lantern and the flames nearby shine into it
        float dh = length(vW - uHero.xz);
        vec3 light = vec3(.08) + vec3(.55, .55, .58) * exp(-dh * dh * .022);
        for (int i = 0; i < 6; i++) { float q = max(0., 1. - length(vW - uL[i].xy) / max(uL[i].z, .1)); light += uLC[i] * q * q; }
        gl_FragColor = vec4(uCol * light, a);
        #include <colorspace_fragment>
      }`,
  });
  fogMesh = new THREE.Mesh(g, m); fogMesh.frustumCulled = false; fogMesh.visible = false;
  fogMesh.renderOrder = -0.5; // before every other see-through thing, so the red warnings lie on top of it
  scene.add(fogMesh);
}
function mapOpen() { // where it can lie: every tile that is not wall or void
  const d = openTex.image.data, g = G.map.grid;
  for (let i = 0; i < W * H; i++) d[i] = g[i] === T.FLOOR || g[i] === T.PILLAR || g[i] === T.LAVA ? 255 : 0;
  openTex.needsUpdate = true;
}
function updateFog(dt, fight, quiet) {
  const F = N.fog;
  fog.t -= dt;
  if (fog.phase === 'wait') { if (fog.t <= 0 && !quiet) { fog.phase = 'stay'; fog.t = F.rise + rnd(F.stay); mapOpen(); } }
  else if (fog.t <= 0 || quiet) { fog.phase = 'wait'; fog.t = F.fall + rnd(F.wait); }
  const goal = fog.phase === 'stay' ? (fight ? F.fight : 1) : 0;
  fog.k = goal > fog.k ? Math.min(goal, fog.k + dt / F.rise) : Math.max(goal, fog.k - dt / (fight ? 1.5 : F.fall));
  fogMesh.visible = fog.k > 0.002;
  if (!fogMesh.visible) return;
  const u = fogMesh.material.uniforms, p = G.player.pos;
  fogMesh.position.set(p.x, 0, p.z); u.uHero.value.copy(p);
  u.uT.value = S.t; u.uAmt.value = fog.k * F.max;
  u.uCol.value.setHex(F.colour[G.biome.id] ?? F.colour.cellar);
  poolLights().forEach((l, i) => { if (i > 5) return; const k = l.intensity / 26 * 0.75; u.uL.value[i].set(l.position.x, l.position.z, l.distance, 0); u.uLC.value[i].set(l.color.r * k, l.color.g * k, l.color.b * k); });
}

// ---------------------------------------------------------------- eyes in the dark
const eyes = { t: 10, list: [] };
function eyesTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 48; const g = c.getContext('2d');
  for (const s of [-1, 1]) {
    g.save(); g.translate(64 + s * 30, 24); g.rotate(s * 0.2);
    const h = g.createRadialGradient(0, 0, 2, 0, 0, 24); h.addColorStop(0, 'rgba(214,222,190,.5)'); h.addColorStop(1, 'rgba(120,130,110,0)'); g.fillStyle = h; g.fillRect(-26, -24, 52, 48);
    g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(0, -13, 17, 0); g.quadraticCurveTo(0, 11, -17, 0); g.fillStyle = '#e9eed2'; g.fill();
    g.beginPath(); g.ellipse(0, -1, 2.6, 6, 0, 0, 7); g.fillStyle = '#000'; g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function buildEyes() {
  const map = eyesTexture();
  for (let i = 0; i < N.eyes.pairs; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false, opacity: 0 }));
    s.renderOrder = 6; s.visible = false; scene.add(s);
    eyes.list.push({ s, live: false });
  }
}
function hideEyes(now = false) { for (const e of eyes.list) { if (now) { e.live = false; e.s.visible = false; } else if (e.live) e.t = Math.max(e.t, e.end); } }
export const VIEW = { rx: Math.cos(CAM_YAW), rz: -Math.sin(CAM_YAW), ux: Math.sin(CAM_YAW), uz: Math.cos(CAM_YAW) }; // on the ground: right on screen, towards the camera
const _v = new THREE.Vector3();
// a place in the dark on screen: nothing in sight on the tile, around it, nor behind it where the eyes are drawn
function darkSpot(y) {
  const E = N.eyes, p = G.player.pos;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, d = rnd([E.near, E.far]), x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    _v.set(x, y, z).project(G.camera); if (Math.abs(_v.x) > 0.9 || Math.abs(_v.y) > 0.82) continue;
    const bx = x - VIEW.ux * y * 1.26, bz = z - VIEW.uz * y * 1.26;
    if ([[x, z], [bx, bz], [bx + 0.9, bz], [bx - 0.9, bz], [bx, bz + 0.9], [bx, bz - 0.9]].some(([X, Z]) => sightAt(X, Z) > E.dark)) continue;
    if (eyes.list.some((e) => e.live && Math.hypot(e.s.position.x - x, e.s.position.z - z) < 2)) continue;
    return [x, z];
  }
  return null;
}
function updateEyes(dt, fight) {
  const E = N.eyes, p = G.player.pos;
  if (fight) hideEyes(); else eyes.t -= dt;
  if (eyes.t <= 0) {
    eyes.t = rnd(E.wait) * (1.25 - 0.07 * G.level); // more of them the deeper it gets
    // heaven has no dark to look out of, unless its light is gone
    if (!G.biome.islands || G.skyDim > 0.5) for (let n = Math.round(rnd(E.group)), i = 0; i < n; i++) {
      const e = eyes.list.find((q) => !q.live), y = rnd([0.7, 1.7]), at = e && darkSpot(y); if (!at) break;
      Object.assign(e, { live: true, t: -rnd([0, 1.4]), end: rnd(E.stay), size: rnd([0.55, 0.9]), blink: rnd([0.9, 1.8]) });
      e.s.position.set(at[0], y, at[1]);
    }
  }
  for (const e of eyes.list) {
    if (!e.live) continue;
    e.t += dt;
    const q = e.s.position;
    if (e.t < e.end && (Math.hypot(q.x - p.x, q.z - p.z) < E.flee || sightAt(q.x, q.z) > 0.12)) e.t = e.t < 0.05 ? 99 : e.end;
    // open slowly, blink once, shut quickly
    const lid = smooth(e.t / 0.7) * (1 - smooth((e.t - e.end) / 0.14)) * smooth(Math.abs(e.t - e.blink) / 0.11);
    if (e.t > e.end + 0.2) { e.live = false; e.s.visible = false; continue; }
    e.s.visible = lid > 0.02; e.s.scale.set(e.size, e.size * 0.375 * lid, 1); e.s.material.opacity = 0.85 * Math.min(1, lid * 1.6);
  }
}

// ---------------------------------------------------------------- statues
let statues = [], grindT = 0;
const joints = new WeakMap(); // geometry -> where it turns: heights and the axis, in the mesh's own units
function jointOf(mesh, band) {
  const known = joints.get(mesh.geometry); if (known) return known;
  const pos = mesh.geometry.attributes.position, b = new THREE.Box3().setFromBufferAttribute(pos), hgt = b.max.y - b.min.y;
  const y0 = b.min.y + band[0] * hgt, y1 = b.min.y + band[1] * hgt; let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < y0 || y > y1) continue; x0 = Math.min(x0, pos.getX(i)); x1 = Math.max(x1, pos.getX(i)); z0 = Math.min(z0, pos.getZ(i)); z1 = Math.max(z1, pos.getZ(i)); }
  const j = new THREE.Vector4(y0, y1, (x0 + x1) / 2, (z0 + z1) / 2); joints.set(mesh.geometry, j); return j;
}
// the turn happens in the vertex shader: everything above the joint (a neck, or a waist in judgement.js), with the folds
// of the robe twisting along. band = its lower and upper end as shares of the model's height
function twisting(src, mesh, uA, band) {
  const m = src.clone(), uNeck = { value: jointOf(mesh, band) };
  m.onBeforeCompile = (sh) => {
    THREE.Material.prototype.onBeforeCompile(sh); // visibility uniforms (lighting.js)
    sh.uniforms.uTurn = uA; sh.uniforms.uNeck = uNeck;
    const TURN = 'float nmA = uTurn * smoothstep(uNeck.x, uNeck.y, position.y), nmC = cos(nmA), nmS = sin(nmA);\n';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTurn; uniform vec4 uNeck;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n{ ${TURN} objectNormal.xz = vec2(nmC * objectNormal.x + nmS * objectNormal.z, nmC * objectNormal.z - nmS * objectNormal.x); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ ${TURN} vec2 q = transformed.xz - uNeck.zw; transformed.xz = uNeck.zw + vec2(nmC * q.x + nmS * q.y, nmC * q.y - nmS * q.x); }`);
  };
  m.customProgramCacheKey = () => 'nmStatue';
  return m;
}
export function makeTwist(g, band) {
  const uA = { value: 0 };
  g.traverse((o) => { if (o.isMesh) o.material = twisting(o.material, o.userData.hull ? o.parent : o, uA, band); });
  return uA;
}
function dressStatue(g) {
  const uA = makeTwist(g, N.statues.neck);
  statues.push({ g, uA, a: 0, passed: false, met: false, spoke: 0 });
}
// Places for statues along the walls the camera sees, one per hall: [x, y, back], back = the side its wall is on. They
// are chosen by a dice of their own (`salt` tells the looks apart), so the depth stays the one its seed describes, and
// they keep clear of everything that stands there.
export function* wallPlaces(want, salt) {
  const B = G.built, map = G.map;
  let seed = ((G.levelSeed ?? 1) * 7 + salt) >>> 0; const dice = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? T.VOID : map.grid[y * W + x]);
  const taken = [];
  const keep = (x, z, r) => { if (Number.isFinite(x) && Number.isFinite(z)) taken.push([x, z, r]); };
  for (const b of B.breakables || []) keep(b.x, b.z, 1.3);
  for (const c of G.chests) keep(c.x, c.z, 2);
  for (const s of B.shrines || []) keep(s.x, s.z, 2.4);
  for (const d of B.decor) keep(d.position.x, d.position.z, 1.5);
  G.levelGroup.traverse((o) => { if (o.userData?.dressing && !o.isMesh) keep(o.position.x, o.position.z, 1.4); });
  for (const s of [map.stairsUp?.arrive, map.stairsDown?.arrive, map.stairsUp, map.stairsDown]) if (s) keep(s.x, s.z, 3);
  for (const [x, y] of map.doorTiles || []) keep(x, y, 2.5);
  const spots = [];
  map.rooms.forEach((r, i) => {
    if (r.boss || (map.isBoss && i === map.stairs)) return;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      if (at(x, y) !== T.FLOOR || map.crackSet?.has((y - 1) * W + x) || map.crackSet?.has(y * W + x - 1)) continue;
      // its back to a wall on the far side; the neighbours along the wall are floor before wall, too: never in a mouth
      const back = [[0, -1], [-1, 0]].find(([a, b]) => at(x + a, y + b) !== T.FLOOR && [-1, 1].every((k) => at(x + a + (b ? k : 0), y + b + (a ? k : 0)) !== T.FLOOR && at(x + (b ? k : 0), y + (a ? k : 0)) === T.FLOOR));
      if (back && !taken.some(([a, b, q]) => Math.hypot(a - x, b - y) < q)) spots.push([x, y, back, i]);
    }
  });
  const halls = new Set();
  while (halls.size < want && spots.length) {
    const [[x, y, back, room]] = spots.splice(Math.floor(dice() * spots.length), 1);
    if (halls.has(room)) continue;
    halls.add(room); yield { x, y, back, dice };
  }
}
export const statueCount = (C) => Math.max(C.min, Math.min(C.max, Math.round(G.map.rooms.length * 0.6)));
// praying monks, looking into the hall. They stand in every biome. Like the other props they block nothing.
function placeStatues() {
  const B = G.built;
  if (B.nmStatues) { statues = B.nmStatues; return; }
  statues = B.nmStatues = [];
  G.levelGroup.traverse((o) => { if (o.userData?.dressing === 'prop_statue') dressStatue(o); });
  for (const { x, y, back: [bx, by], dice } of wallPlaces(statueCount(N.statues) - statues.length, 977)) {
    const g = getModel('prop_statue', N.statues.size); if (!g) return; // the model did not load: a depth without them
    const o = new THREE.Group(); o.add(g);
    o.position.set(x + bx * 0.1, 0, y + by * 0.1);
    o.rotation.y = Math.atan2(by, -bx) + (dice() - 0.5) * 0.5; // the model looks along +x
    o.userData.dressing = 'nightmare_statue';
    G.levelGroup.add(o); dressStatue(o);
  }
}
function updateStatues(dt, quiet) {
  const C = N.statues, p = G.player.pos; grindT -= dt;
  for (const s of statues) {
    const q = s.g.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
    if (quiet || d > C.far || sightAt(q.x, q.z) < 0.3) continue;
    if (d < C.near) s.met = true;
    // only once the hero has come by and looks elsewhere. Look at it and it stands still, wherever it had got to
    const seen = -(Math.sin(G.player.face) * dx + Math.cos(G.player.face) * dz) / (d || 1) > 0.1;
    if (!s.met || seen || d < 1) continue;
    let a = Math.atan2(-dz, dx) - s.g.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a));
    const goal = Math.max(-C.reach, Math.min(C.reach, a)), step = goal - s.a;
    if (Math.abs(step) < 0.02) continue;
    if (Math.abs(step) > 0.5 && grindT <= 0) { grindT = C.quiet; const [x, z] = ear(q.x - p.x, q.z - p.z); playAround(pickOne(['stone1', 'stone2']), { x: x * 0.4, z: z * 0.4 + 0.6, gain: 0.5, rate: 0.85 + Math.random() * 0.15 }); }
    s.a += Math.sign(step) * Math.min(Math.abs(step), dt * C.turn * Math.min(1, 0.25 + Math.abs(step)));
    s.uA.value = s.a;
  }
}

// ---------------------------------------------------------------- whispers and footsteps
const WHISPERS = Array.from({ length: N.whisper.n }, (_, i) => `whisper${i + 1}`), MURMUR = 'murmur';
const snd = { heard: { steps: 0, whispers: 0 }, whisper: 30, steps: 40, moving: 0, walk: null, last: null, said: [], foot: 0 };
// a direction on the ground as the player hears it: x right, z towards them
export const ear = (x, z) => [x * VIEW.rx + z * VIEW.rz, x * VIEW.ux + z * VIEW.uz];

function whisper() {
  const left = WHISPERS.filter((w) => !snd.said.includes(w)), name = Math.random() < 0.2 ? MURMUR : pickOne(left);
  const side = Math.random() < 0.5 ? -1 : 1, W1 = N.whisper;
  // at one ear, or passing behind the head to the other
  const len = playAround(name, { x: side * 0.8, z: 0.35, x1: name === MURMUR || Math.random() < 0.3 ? -side * 0.8 : null, gain: W1.gain });
  if (!len) return 0;
  snd.heard.whispers++;
  if (name !== MURMUR) { snd.said.push(name); if (snd.said.length > 5) snd.said.shift(); }
  duckMusic(len, W1.duck);
  return len;
}
function footstep(last) {
  let n; do n = 1 + Math.floor(Math.random() * 4); while (n === snd.foot); snd.foot = n; snd.heard.steps++;
  const w = snd.walk, near = last ? 0.9 : 2.2 - 0.9 * Math.min(1, w.n / 10); // they catch up
  return playAround(`step_${G.biome.id === 'forest' ? 'soft' : 'stone'}${n}`, { x: (n % 2 ? 1 : -1) * 0.25, z: near, gain: N.steps.gain * (last ? 1.25 : 1), rate: 0.86 + Math.random() * 0.08, lowpass: last ? 6000 : 3200 });
}
function updateSounds(dt, fight) {
  const p = G.player, C = N.steps, was = snd.last;
  const speed = was && dt > 0 ? Math.hypot(p.pos.x - was[0], p.pos.z - was[1]) / dt : 0;
  snd.last = [p.pos.x, p.pos.z];
  const walks = speed > 1.2;
  snd.moving = walks ? snd.moving + dt : 0; snd.rest = walks ? 0 : (snd.rest || 0) + dt;
  if (fight || p.dead) { snd.walk = null; return; } // nobody whispers into a fight
  if (S.lull < 3) return;
  if (snd.walk) {
    const w = snd.walk; w.t -= dt; w.all += dt;
    if (w.end) { if (w.t <= 0) { footstep(true); done(); } }
    else if (snd.rest > 0.12) { w.end = true; w.t = C.last; } // the hero stands. One more
    else if (w.all > C.max) done();
    else if (w.t <= 0) { w.n++; w.t += C.pace * (0.96 + Math.random() * 0.08); footstep(false); }
    return;
  }
  snd.whisper -= dt; snd.steps -= dt;
  if (snd.steps <= 0 && snd.moving > C.walk) { snd.walk = { t: C.pace / 2, n: 0, all: 0, end: false }; return; }
  if (snd.whisper <= 0 && !voiceBusy()) snd.whisper = whisper() ? rnd(N.whisper.wait) : 5;
}
function done() { snd.walk = null; snd.steps = rnd(N.steps.wait); snd.whisper = Math.max(snd.whisper, 8); }

// ---------------------------------------------------------------- for tests and a look at it
/** The state right now. `set` changes clocks: { fog, eyes, whisper, steps } in seconds until the next one. */
export function nightmareInfo(set = {}) {
  if (set.mode) mode = set.mode;
  if (set.fog !== undefined) { fog.phase = 'wait'; fog.t = set.fog; }
  if (set.eyes !== undefined) eyes.t = set.eyes;
  if (set.whisper !== undefined) snd.whisper = set.whisper;
  if (set.steps !== undefined) snd.steps = set.steps;
  return {
    on: S.on, drain: gradeU.uDrain.value, vig: gradeU.uVig.value, fog: fogMesh.visible ? fog.k : 0, eyes: eyes.list.filter((e) => e.live).map((e) => ({ x: e.s.position.x, z: e.s.position.z, sight: sightAt(e.s.position.x, e.s.position.z), shows: e.s.visible })),
    statues: S.on ? statues.map((s) => ({ x: s.g.position.x, z: s.g.position.z, turn: s.a, met: s.met })) : [], walk: snd.walk && { ...snd.walk }, heard: { ...snd.heard }, clocks: { whisper: snd.whisper, steps: snd.steps, eyes: eyes.t, fog: fog.t },
  };
}
