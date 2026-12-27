// What makes Judgement a judgement (ADR 0141). Nightmare is darkness, Judgement is too much light: something sees you,
// all the time, and keeps the books. Looks and sounds only, no rule of the game changes. Six effects, each with a switch
// of its own (debug menu, or the playtest tools on F7):
//   eye       a cold light from above searches the halls, finds the hero, rests on them; in a fight it stays
//   heat      in a fight the edges of the picture glow white-hot, faintly
//   gold      the world tips over into black, gold and white; blood, fire, loot and magic keep their colours
//   ash       flakes and charred feathers sink down and settle on the floor
//   statues   kneeling penitents turn at the waist, in plain sight, and point at the hero
//   verdict   a far choir or trombones, and a voice that reads out what the hero has done, with the true numbers
// Everything rests in the town, in the Lab and in the Archon's fight. Red ground warnings stay clear: the grade spares
// them (grade.js), and the light and the ash are drawn beneath them.
import * as THREE from 'three';
import { G } from './state.js';
import { RUN } from './data.js';
import { W, H, T } from './dungeon.js';
import { getModel } from './assets.js';
import { gradeU } from './grade.js';
import { sightAt, visUniforms } from './lighting.js';
import { loadDread, playAround, duckMusic, voiceBusy, voiceAudible, loadCourt, courtReady, playCourt, speakCourt } from './audio.js';
import { LEVEL_MODES, archonsTurn, clash, makeTwist, wallPlaces, statueCount, VIEW, ear, rnd, cl, smooth, pickOne } from './nightmare.js';

export const JUDGEMENT = {
  tier: 2,
  gold: { max: 0.86, fight: 0.5, out: 4, back: 0.8 },   // share of colour turned; share in a fight; seconds to turn and to ease
  heat: { max: 0.34, close: 5, open: 1.8, hold: 0.8, breath: 0.05, sec: 6 },
  eye: {
    size: 2.7, first: [8, 16], wait: [22, 48], stops: [2, 4], near: 3, far: 8.5, pace: 5, chase: 8,
    find: 0.75, rest: [3, 6], after: 1.6, open: 0.8, shut: 0.35, blink: [2.5, 6], height: 15,
    light: 0.7, haze: 0.13, shaft: 0.24, fight: 0.65,    // light it throws, its haze on the floor, the beam; share of all that in a fight
    biome: { heaven: 0.55, cellar: 0.65 }, // bright floors need less
  },
  ash: { flakes: 130, feathers: 26, box: 28, top: 6.5, fall: [0.35, 0.8], lie: 0.28 },
  statues: { min: 3, max: 6, size: 1.45, far: 15, turn: 0.55, reach: 1.9, waist: [0.36, 0.52], aim: 0.5, quiet: 12 },
  verdict: { first: [22, 40], wait: [95, 170], lull: 3, prelude: 2.2, duck: 0.45, gain: 1.25, music: 0.5, caption: 2.6 },
};
const J = JUDGEMENT;
export const JUDGEMENT_FX = [
  ['eye', 'the Eye'], ['heat', 'white heat at the edges'], ['gold', 'black, gold and white'],
  ['ash', 'ash and feathers'], ['statues', 'pointing statues'], ['verdict', 'the verdict (voice, choir)'],
];

// ---------------------------------------------------------------- switches
const KEY = 'seraphfall.judgement', params = new URLSearchParams(location.search);
const MODES = ['auto', 'on', 'off'], NAMES = { auto: 'by difficulty', on: 'always', off: 'off' };
let mode = MODES.includes(params.get('judgement')) ? params.get('judgement') : 'auto';
let off = new Set(); // the effects switched off, kept in this browser
try { off = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) { /* storage unavailable */ }
const has = (id) => !off.has(id);
export function toggleJudgement(id) {
  if (off.has(id)) off.delete(id); else off.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...off])); } catch (e) { /* storage unavailable */ }
}
/** Rows for the debug menu and the playtest tools: one for all of it, one per effect. */
export const judgementRows = () => [
  { label: () => `Judgement effects: ${NAMES[mode]}  (Enter: by difficulty, always, off)`, run: () => { mode = MODES[(MODES.indexOf(mode) + 1) % 3]; } },
  ...JUDGEMENT_FX.map(([id, name]) => ({ label: () => `· Judgement, ${name}: ${has(id) ? 'ON' : 'off'}`, run: () => toggleJudgement(id) })),
];

// ---------------------------------------------------------------- state
const S = { on: false, t: 0, gold: 0, heat: 0, lull: 9, still: 9, built: null };
const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let scene;
export function initJudgement(s) { scene = s; buildEye(); buildAsh(); }

export function updateJudgement(dt) {
  const here = !!(G.player && G.map && G.built) && LEVEL_MODES.has(G.mode) && !G.lab;
  const on = here && !G.map.isTown && (mode === 'on' || (mode === 'auto' && RUN.tier === J.tier));
  G.judged = on; // Nightmare's own look stays away (nightmare.js)
  if (!on) {
    if (S.on) { S.on = false; S.gold = S.heat = 0; eyeAway(true); ash.mesh.visible = false; hush(); }
    gradeU.uGold.value = gradeU.uHeat.value = 0;
    return;
  }
  if (!S.on || S.built !== G.built) arrive();
  S.on = true;
  if (G.mode !== 'play') return; // menus: the picture holds its breath
  S.t += dt;
  const quiet = archonsTurn(), fight = !!G.inCombat && !quiet, blows = fight && clash();
  S.lull = fight ? 0 : S.lull + dt; S.still = blows ? 0 : S.still + dt;

  // colours and edges
  const g = has('gold') && !quiet ? (fight ? J.gold.fight : 1) : 0;
  S.gold = g > S.gold ? Math.min(g, S.gold + dt / J.gold.out) : Math.max(g, S.gold - dt / J.gold.back);
  S.heat = cl(S.heat + (has('heat') && blows ? dt / J.heat.close : quiet || !has('heat') || S.still > J.heat.hold ? -dt / J.heat.open : 0));
  gradeU.uGold.value = smooth(S.gold) * J.gold.max;
  gradeU.uHeat.value = smooth(S.heat) * (J.heat.max + (calm ? 0 : Math.sin(S.t * Math.PI * 2 / J.heat.sec) * J.heat.breath));

  updateVerdict(dt, fight || quiet);
  updateEye(dt, blows, quiet);
  updateAsh(quiet);
  updateStatues(dt, quiet);
}

// a depth (or the way back from town): its statues stand, its clocks start
function arrive() {
  const fresh = S.built !== G.built;
  S.built = G.built; S.gold = S.heat = 0; S.lull = S.still = 9;
  eyeAway(true); eye.t = rnd(J.eye.first);
  hush(); V.t = rnd(J.verdict.first); V.opened = false;
  mapOpen();
  if (fresh) { placeStatues(); loadDread(); loadCourt(); }
}

// ---------------------------------------------------------------- the Eye
// A pool of light with an iris, drawn in the shape of an eye that opens and shuts, and the beam it comes down in.
const eye = { phase: 'away', t: 10, k: 0, lid: 0, wide: 0, x: 0, z: 0, tx: 0, tz: 0, stops: 0, blink: 3, seen: 0 };
let pool, shaft, openTex;
const eyeU = {
  uK: { value: 0 }, uLid: { value: 0 }, uWide: { value: 0 }, uT: { value: 0 }, uLight: { value: 0 }, uHaze: { value: 0 }, uAt: { value: new THREE.Vector2() },
  tOpen: { value: null }, uSize: { value: new THREE.Vector2(W, H) }, uVisMap: visUniforms.uVisMap, uVisOn: visUniforms.uVisOn,
};
function buildEye() {
  openTex = new THREE.DataTexture(new Uint8Array(W * H), W, H, THREE.RedFormat); openTex.magFilter = openTex.minFilter = THREE.LinearFilter; openTex.unpackAlignment = 1;
  eyeU.tOpen.value = openTex;
  // on the ground, turned so that its corners lie left and right on the screen. Two passes: the first multiplies what is
  // there (real light: it brings out the floor and whoever stands on it), the second lays a thin haze over it
  const R = J.eye.size * 1.5, vertexShader = /* glsl */`
    uniform vec2 uAt; varying vec2 vP, vW;
    void main() {
      vP = position.xy * ${R.toFixed(2)};
      vW = uAt + vP.x * vec2(${VIEW.rx.toFixed(5)}, ${VIEW.rz.toFixed(5)}) + vP.y * vec2(${VIEW.ux.toFixed(5)}, ${VIEW.uz.toFixed(5)});
      gl_Position = projectionMatrix * viewMatrix * vec4(vW.x, .06, vW.y, 1.);
    }`;
  const body = /* glsl */`
    uniform sampler2D tOpen, uVisMap; uniform vec2 uSize; uniform float uK, uLid, uWide, uT, uLight, uHaze, uVisOn; varying vec2 vP, vW;
    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float ring(float a) { float i = floor(a); return mix(hash(i), hash(i + 1.), smoothstep(0., 1., a - i)); }
    float pattern() {
      vec2 cell = (vW + .5) / uSize;
      float seen = mix(1., texture2D(uVisMap, cell).r, uVisOn) * smoothstep(.35, .9, texture2D(tOpen, cell).r);
      vec2 p = vP / ${J.eye.size.toFixed(2)};
      float d = length(p), w = 1.35;
      // the lids: two arcs that meet in the corners
      float lid = (1. - (p.x * p.x) / (w * w)) * uLid * 1.12, open = smoothstep(0., .16, lid - abs(p.y));
      float a = (atan(p.y, p.x) / 6.28318 + .5) * 46.;
      float fibre = mix(ring(mod(a + uT * .15, 46.)), ring(mod(a * 2. - uT * .1, 92.)), .4);
      float pupil = mix(.2, .36, uWide);
      float iris = smoothstep(pupil - .06, pupil + .1, d) * (1. - smoothstep(.86, 1., d));
      float white = smoothstep(.96, 1.06, d) * (1. - smoothstep(1.1, 1.4, d)) * .28;
      float rim = exp(-pow((d - .9) / .06, 2.)) * .55 + exp(-pow((d - pupil - .05) / .05, 2.)) * .4;
      return seen * open * uK * (iris * (.5 + .5 * fibre) + rim + white + .3 * (1. - smoothstep(0., pupil, d)));
    }`;
  const uniforms = eyeU, geo = new THREE.PlaneGeometry(2, 2);
  const light = new THREE.ShaderMaterial({
    uniforms, vertexShader, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    fragmentShader: `${body} void main() { gl_FragColor = vec4(vec3(.86, .95, 1.) * pattern() * uLight, 1.); }`,
  });
  const haze = new THREE.ShaderMaterial({
    uniforms, vertexShader, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    fragmentShader: `${body} void main() { gl_FragColor = vec4(vec3(.8, .92, 1.), pattern() * uHaze); }`,
  });
  pool = new THREE.Group();
  [light, light, haze].forEach((m, i) => { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; q.renderOrder = -0.45 + i * 0.01; pool.add(q); }); // before every other see-through thing: the red warnings lie on top
  // the beam: upright, facing the camera, narrow at the top
  const s = J.eye, g = new THREE.PlaneGeometry(2, 1);
  shaft = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...eyeU, uBeam: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform vec2 uAt; uniform float uLid; varying vec2 vP;
      void main() {
        float h = position.y + .5; vP = vec2(position.x, h);
        float w = mix(${(s.size * 1.02).toFixed(2)}, .5, h) * mix(.7, 1., uLid);
        vec2 q = uAt + position.x * w * vec2(${VIEW.rx.toFixed(5)}, ${VIEW.rz.toFixed(5)});
        gl_Position = projectionMatrix * viewMatrix * vec4(q.x, h * ${s.height.toFixed(1)}, q.y, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform float uBeam, uT; varying vec2 vP;
      void main() {
        float x = abs(vP.x), soft = pow(1. - x, 1.6);
        float streak = .8 + .2 * sin(vP.x * 17. + uT * .5) * sin(vP.x * 7. - uT * .33);
        gl_FragColor = vec4(vec3(.82, .93, 1.), soft * streak * smoothstep(0., .1, vP.y) * mix(.45, 1., vP.y) * uBeam);
      }`,
  }));
  shaft.frustumCulled = false; shaft.renderOrder = -0.4;
  pool.visible = shaft.visible = false; scene.add(pool, shaft);
}
function mapOpen() { // where light can fall: every tile that is not wall or void
  const d = openTex.image.data, g = G.map.grid;
  for (let i = 0; i < W * H; i++) d[i] = g[i] === T.FLOOR || g[i] === T.PILLAR || g[i] === T.LAVA ? 255 : 0;
  openTex.needsUpdate = true;
}
function eyeAway(now = false) {
  if (eye.phase !== 'away') { eye.phase = 'away'; eye.t = rnd(J.eye.wait); }
  if (now) { eye.k = eye.lid = eye.wide = 0; pool.visible = shaft.visible = false; }
}
// a tile in sight, in a ring around the hero
function litTile(r0, r1) {
  const p = G.player.pos;
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, r = rnd([r0, r1]), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
    if (G.map.grid[Math.round(z) * W + Math.round(x)] === T.FLOOR && sightAt(x, z) > 0.5) return [x, z];
  }
  return null;
}
function openEye(at) { [eye.x, eye.z] = [eye.tx, eye.tz] = at; eye.lid = 0; eye.k = 1; eye.blink = rnd(J.eye.blink); }
function findHero(sec) {
  const p = G.player.pos;
  if (eye.phase === 'away' && eye.lid < 0.05) openEye([p.x, p.z]);
  if (eye.phase !== 'hero') { eye.seen++; playCourt(pickOne(['gaze1', 'gaze2']), 0.5); }
  eye.phase = 'hero'; eye.t = sec;
}
function updateEye(dt, blows, quiet) {
  const E = J.eye, p = G.player.pos;
  if (quiet || !has('eye')) eyeAway();
  else if (blows) { findHero(E.after); } // a fight: it does not look away
  else if (V.speaking > 0) findHero(Math.max(eye.t, 1)); // the verdict is read to a face
  eye.t -= dt;
  if (eye.phase === 'away' && eye.t <= 0 && !quiet && has('eye')) {
    const at = litTile(E.near + 1, E.far);
    if (at) { openEye(at); eye.phase = 'search'; eye.stops = Math.round(rnd(E.stops)); eye.t = 1.4; } else eye.t = 3;
  } else if (eye.phase === 'search' && eye.t <= 0) {
    // from place to place, a moment on each. Then it has found the hero, or it goes
    const at = eye.stops-- > 0 && litTile(E.near, E.far);
    if (at) { [eye.tx, eye.tz] = at; eye.t = Math.hypot(at[0] - eye.x, at[1] - eye.z) / E.pace + rnd([0.6, 1.6]); }
    else if (Math.random() < E.find) findHero(rnd(E.rest)); else eyeAway();
  } else if (eye.phase === 'hero' && eye.t <= 0) eyeAway();
  if (eye.phase === 'hero') { eye.tx = p.x; eye.tz = p.z; }

  // it glides, slowing down as it arrives
  const dx = eye.tx - eye.x, dz = eye.tz - eye.z, d = Math.hypot(dx, dz), v = Math.min(eye.phase === 'hero' ? E.chase : E.pace, d * 4), step = d > 1e-3 ? Math.min(1, v * dt / d) : 0;
  eye.x += dx * step; eye.z += dz * step;
  const there = eye.phase !== 'away';
  eye.blink -= dt; if (eye.blink < -0.3) eye.blink = rnd(E.blink);
  const lid = there ? 1 : 0;
  eye.lid = lid > eye.lid ? Math.min(1, eye.lid + dt / E.open) : Math.max(0, eye.lid - dt / E.shut);
  eye.wide += ((eye.phase === 'hero' ? 1 : 0) - eye.wide) * Math.min(1, dt * 3);
  const shut = eye.blink < 0 && !blows && !calm ? 1 - smooth(Math.abs(eye.blink + 0.15) / 0.15) : 0; // now and then it blinks
  const see = eye.phase === 'hero' ? 1 : smooth(sightAt(eye.x, eye.z) / 0.6);
  const k = (E.biome[G.biome.id] ?? 1) * (1 - (1 - E.fight) * (blows ? 1 : 0)) * see;
  eye.k += (k - eye.k) * Math.min(1, dt * 5);
  pool.visible = shaft.visible = eye.lid > 0.01;
  if (!pool.visible) return;
  eyeU.uAt.value.set(eye.x, eye.z); eyeU.uK.value = 1; eyeU.uT.value = S.t; eyeU.uWide.value = smooth(eye.wide);
  eyeU.uLid.value = smooth(eye.lid) * (1 - 0.94 * shut);
  eyeU.uLight.value = E.light * eye.k; eyeU.uHaze.value = E.haze * eye.k;
  shaft.material.uniforms.uBeam.value = E.shaft * eye.k * smooth(eye.lid) * (1 - 0.6 * shut);
}

// ---------------------------------------------------------------- ash and feathers
// one draw call; every flake finds its own way in the vertex shader: down, swaying, then flat on the floor for a while
const ash = { mesh: null };
function ashTexture() { // left: a charred feather, right: a flake of ash. red channel = how pale, green = ember, alpha = shape
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.translate(64, 64);
  const edge = (k) => { g.beginPath(); g.moveTo(-58, 3); g.bezierCurveTo(-30, -24 * k, 22, -30 * k, 56, -6); g.bezierCurveTo(30, 20 * k, -20, 22 * k, -58, 3); };
  edge(1); g.fillStyle = 'rgb(120,0,0)'; g.fill();
  g.globalCompositeOperation = 'source-atop';
  const tip = g.createLinearGradient(-58, 0, 58, 0); tip.addColorStop(0, 'rgb(190,0,0)'); tip.addColorStop(0.5, 'rgb(120,0,0)'); tip.addColorStop(0.8, 'rgb(22,0,0)'); tip.addColorStop(1, 'rgb(10,120,0)'); g.fillStyle = tip; g.fillRect(-64, -64, 128, 128);
  g.strokeStyle = 'rgba(20,0,0,.5)'; g.lineWidth = 1.6; // barbs
  for (let x = -46; x < 54; x += 5) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, s * 26); g.stroke(); }
  g.strokeStyle = 'rgb(225,0,0)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(-60, 4); g.quadraticCurveTo(0, -5, 50, -5); g.stroke(); // quill
  g.globalCompositeOperation = 'destination-out'; g.lineWidth = 3; // splits
  for (const [x, s] of [[-12, 1], [18, -1], [34, 1], [40, -1]]) { g.beginPath(); g.moveTo(x, s * 6); g.lineTo(x + 14, s * 28); g.stroke(); }
  g.globalCompositeOperation = 'source-over';
  g.setTransform(1, 0, 0, 1, 192, 64);
  g.fillStyle = 'rgb(150,0,0)'; g.beginPath(); [40, 26, 46, 30, 38, 22, 44, 28, 36].forEach((r, i) => { const a = i / 9 * 6.283; g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.8); }); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = false; return t;
}
function buildAsh() {
  const A = J.ash, n = A.flakes + A.feathers, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = n;
  const a = new Float32Array(n * 4), b = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const f = i < A.feathers;
    a.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    b.set([f ? 1 : 0, f ? rnd([0.55, 0.85]) : rnd([0.07, 0.14])], i * 2);
  }
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('kind', new THREE.InstancedBufferAttribute(b, 2));
  ash.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { tMap: { value: ashTexture() }, tOpen: { value: openTex }, uSize: { value: new THREE.Vector2(W, H) }, uVisMap: visUniforms.uVisMap, uVisOn: visUniforms.uVisOn, uT: { value: 0 }, uHero: { value: new THREE.Vector3() }, uMove: { value: calm ? 0.3 : 1 }, uDay: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec4 seed; attribute vec2 kind; uniform sampler2D tOpen, uVisMap; uniform vec2 uSize; uniform float uT, uMove, uVisOn, uDay; uniform vec3 uHero;
      varying vec2 vUv; varying float vA, vLight, vGlow;
      const float BOX = ${A.box.toFixed(1)}, TOP = ${A.top.toFixed(1)}, LIE = ${A.lie.toFixed(2)};
      void main() {
        float speed = mix(${A.fall[0].toFixed(2)}, ${A.fall[1].toFixed(2)}, seed.w) * mix(.8, 1., kind.x);
        float life = TOP / speed / (1. - LIE), c = uT / life + seed.z, n = floor(c), k = c - n;
        float air = 1. - smoothstep(.8, 1., k / (1. - LIE)), fall = min(1., k / (1. - LIE));  // 1 in the air, 0 on the floor
        vec2 base = fract(seed.xy + n * vec2(.618, .387)) * BOX;
        float swing = uT * (1.1 + seed.y) + seed.x * 40., on = fall * TOP / speed;            // on the floor it lies still
        vec2 drift = vec2(.22, .13) * on + kind.x * .55 * uMove * air * vec2(sin(swing), cos(swing * .7)) + .18 * vec2(sin(on + seed.x * 9.), cos(on * .8 + seed.y * 9.));
        vec2 at = mod(base + drift - uHero.xz + BOX * .5, BOX) - BOX * .5 + uHero.xz;
        vec3 w = vec3(at.x, max(.05 + seed.x * .03, TOP * (1. - fall)), at.y);
        // a frame that tumbles in the air and comes to rest flat
        float yaw = seed.y * 6.28 + sin(swing * .5) * .5 * air, tilt = air * uMove * (kind.x > .5 ? sin(swing) * 1.05 : uT * (1. + seed.x) * 2.);
        vec3 U = vec3(cos(yaw), 0., sin(yaw)), F = vec3(-sin(yaw), 0., cos(yaw)), D = F * cos(tilt) + vec3(0., sin(tilt), 0.);
        w += (U * position.x + D * position.y * mix(1., .5, kind.x)) * kind.y;
        vec2 cell = (at + .5) / uSize;
        float seen = mix(1., texture2D(uVisMap, cell).r, uVisOn), dh = length(at - uHero.xz);
        vA = seen * smoothstep(0., .06, k) * (1. - smoothstep(.93, 1., k)) * (1. - smoothstep(BOX * .4, BOX * .5, max(abs(at.x - uHero.x), abs(at.y - uHero.z))));
        vA *= mix(step(.9, texture2D(tOpen, cell).r), 1., step(.3, w.y)); // none lies on a wall or on nothing
        vLight = max(uDay, .16 + .84 * exp(-dh * dh * .028));
        vGlow = .55 + .45 * sin(uT * 2.3 + seed.x * 50.);
        vUv = vec2(uv.x * .5 + (kind.x > .5 ? 0. : .5), uv.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; varying vec2 vUv; varying float vA, vLight, vGlow;
      void main() {
        vec4 t = texture2D(tMap, vUv); float a = t.a * vA; if (a < .02) discard;
        gl_FragColor = vec4(t.r * vec3(1., .97, .92) * vLight + vec3(1., .3, .05) * t.g * 1.6 * vGlow, a * .92);
      }`,
  }));
  ash.mesh.frustumCulled = false; ash.mesh.renderOrder = -0.35; ash.mesh.visible = false; scene.add(ash.mesh);
}
function updateAsh(quiet) {
  const m = ash.mesh; m.visible = has('ash') && !quiet;
  if (!m.visible) return;
  const u = m.material.uniforms; u.uT.value = S.t + 100; u.uHero.value.copy(G.player.pos); u.uDay.value = G.biome.islands ? 0.8 : 0;
}

// ---------------------------------------------------------------- the penitents
// They kneel along the walls and make no secret of it: whoever enters, they turn at the waist and point.
let statues = [], grindT = 0;
function placeStatues() {
  const B = G.built;
  if (B.jdStatues) { statues = B.jdStatues; return; }
  statues = B.jdStatues = [];
  for (const { x, y, back: [bx, by], dice } of wallPlaces(statueCount(J.statues), 4513)) {
    const g = getModel('prop_penitent', J.statues.size); if (!g) return; // the model did not load: a depth without them
    const o = new THREE.Group(); o.add(g);
    o.position.set(x - bx * 0.1, 0, y - by * 0.1);
    o.rotation.y = Math.atan2(by, -bx) + (dice() - 0.5) * 0.3; // the model looks along +x
    o.userData.dressing = 'judgement_statue';
    G.levelGroup.add(o); statues.push({ g: o, uA: makeTwist(o, J.statues.waist), a: 0, v: 0 });
  }
}
function updateStatues(dt, quiet) {
  const C = J.statues, p = G.player.pos, on = has('statues'); grindT -= dt;
  for (const s of statues) {
    s.g.visible = on;
    const q = s.g.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
    if (!on || quiet || d > C.far || d < 0.8 || sightAt(q.x, q.z) < 0.3) { s.v = 0; continue; }
    let a = Math.atan2(-dz, dx) - s.g.rotation.y; a = Math.atan2(Math.sin(a), Math.cos(a));
    const step = Math.max(-C.reach, Math.min(C.reach, a + C.aim)) - s.a; // the sculpted hand points `aim` beside the model's front
    // stone: it starts late, moves slowly and stops when it points
    if (s.v === 0 ? Math.abs(step) < 0.14 : Math.abs(step) < 0.015) { s.v = 0; continue; }
    if (s.v === 0 && Math.abs(step) > 0.5 && grindT <= 0) { grindT = C.quiet; const [x, z] = ear(q.x - p.x, q.z - p.z); playAround(pickOne(['stone1', 'stone2']), { x: x * 0.4, z: z * 0.4 + 0.4, gain: 0.45, rate: 0.7 + Math.random() * 0.1 }); }
    s.v = Math.min(1, s.v + dt * 1.5);
    s.a += Math.sign(step) * Math.min(Math.abs(step), dt * C.turn * s.v * Math.min(1, 0.3 + Math.abs(step)));
    s.uA.value = s.a;
  }
}

// ---------------------------------------------------------------- the verdict
// What the court knows, with the clip that names it and what it has to say about it. Every number is the run's own.
const hours = () => Math.floor((performance.now() - (G.run.startTime || performance.now())) / 3600000);
export const DEEDS = [
  { id: 'slain', min: 10, n: () => G.run.kills, text: 'slain.', tails: [['unrepentant', 'Unrepentant.'], ['asked', 'Not one of them was asked.'], ['counted_we', 'You did not count them. We did.'], ['walk', 'And still you walk on.']], weight: 3 },
  { id: 'chests', min: 2, n: () => G.run.chests, text: 'chests emptied.', tails: [['thief', 'Thief.'], ['yours', 'None of it was yours.']] },
  { id: 'broken', min: 5, n: () => G.run.broken, text: 'things broken.', tails: [['nothing', 'For nothing.']] },
  { id: 'deaths', min: 1, n: () => G.run.deaths, text: 'deaths of your own.', one: ['death1', 'One death of your own.'], tails: [['paid', 'They paid for nothing.', 'paid1', 'It paid for nothing.'], ['back', 'You keep coming back. So do we.']], weight: 2 },
  { id: 'names', min: 2, n: () => G.run.elites, text: 'of them had names.', tails: [['remember', 'We remember them.'], ['learned', 'You never learned one.']] },
  { id: 'hours', min: 2, n: hours, text: 'hours in here.', tails: [['time', 'The court has time.']] },
];
const OPENERS = [['see', 'We see you.'], ['still', 'Stand still. You are being counted.'], ['step', 'Every step is written down.'], ['light', 'Come into the light.']];
const V = { t: 30, speaking: 0, opened: false, said: [], count: 0, last: null, ticket: 0 };

/** The clips of a number from 1 to 9999: 1286 -> 'one thousand', 'two hundred', 'and eighty-six'. */
export function numberClips(n) {
  n = Math.min(9999, Math.floor(n));
  const out = [], th = Math.floor(n / 1000), hu = Math.floor(n % 1000 / 100), r = n % 100;
  if (th) out.push(`n${th * 1000}`);
  if (hu) out.push(`n${hu * 100}`);
  if (r) out.push(`${out.length ? 'a' : 'n'}${r}`);
  return out;
}
/** What it says next: { id, parts: [[clip, pause before it]], lines: [[text, index of its first clip]] }. */
export function nextVerdict(pick = null) {
  if (!pick && G.map.isBoss && !V.opened) return { id: 'enter', parts: [['enter', 0]], lines: [['Enter. The sentence is already written.', 0]] };
  if (!pick && !V.count && G.level === 1) return { id: 'session', parts: [['session', 0]], lines: [['The court is in session.', 0]] };
  const know = DEEDS.map((d) => ({ d, n: Math.floor(d.n() || 0) })).filter((q) => q.n >= q.d.min);
  const fresh = know.filter((q) => !V.said.slice(-2).includes(q.d.id)), from = pick ? know.filter((q) => q.d.id === pick) : fresh.length ? fresh : know;
  if (!from.length) { if (pick) return null; const [c, text] = pickOne(OPENERS); return { id: 'opener', parts: [[c, 0]], lines: [[text, 0]] }; }
  const { d, n } = pickOne(from.flatMap((q) => Array(q.d.weight || 1).fill(q)));
  const left = d.tails.filter((t) => !V.said.includes(t[0])), tail = pickOne(left.length ? left : d.tails), one = n === 1 && d.one;
  const parts = one ? [[d.one[0], 0]] : [...numberClips(n).map((c, i) => [c, i ? 0.03 : 0]), [d.id, 0.05]];
  const lines = [[one ? d.one[1] : `${n.toLocaleString('en-US')} ${d.text}`, 0], [one && tail[3] ? tail[3] : tail[1], parts.length]];
  parts.push([one && tail[2] ? tail[2] : tail[0], 0.6]);
  return { id: d.id, tail: tail[0], parts, lines };
}
let box = null;
function caption(text) {
  if (!box) { box = document.createElement('div'); box.id = 'verdict'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  if (!text) { box.classList.remove('show'); return; }
  const s = document.createElement('span'); s.textContent = text; box.append(s); requestAnimationFrame(() => s.classList.add('in'));
  box.classList.add('show');
}
function hush() { V.speaking = 0; V.queue = null; V.ticket++; if (box) { box.classList.remove('show'); box.replaceChildren(); } }
function speak(what = nextVerdict()) {
  if (!what) return false;
  const C = J.verdict, ticket = ++V.ticket;
  const run = (starts, sec) => {
    if (ticket !== V.ticket) return; // left the depth meanwhile
    // without sound the lines still appear, one after the other
    const at = what.lines.map(([, i], k) => starts[i] ?? C.prelude + k * 1.8), len = sec || at.at(-1) + 1.8;
    V.speaking = len; V.clock = 0; V.end = len + C.caption; V.queue = what.lines.map(([text], k) => [at[k], text]);
    box?.replaceChildren();
  };
  V.last = what; V.count++; V.opened = true; V.said.push(what.id, ...(what.tail ? [what.tail] : [])); V.said = V.said.slice(-6);
  playCourt(pickOne(['choir1', 'choir2', 'horn1', 'horn2']), C.music);
  if (!voiceAudible() || !speakCourt(what.parts, { delay: C.prelude, gain: C.gain }, (starts, sec) => { if (sec) duckMusic(sec + 0.5, C.duck); run(starts, sec); })) run([], 0);
  return true;
}
function updateVerdict(dt, fight) {
  const C = J.verdict;
  if (V.queue) { // under way: it finishes even if a fight breaks out
    V.speaking -= dt; V.clock += dt;
    while (V.queue.length && V.clock >= V.queue[0][0]) caption(V.queue.shift()[1]);
    if (V.clock >= V.end) { V.queue = null; V.speaking = 0; caption(null); }
    return;
  }
  if (!has('verdict') || fight || G.player.dead || S.lull < C.lull) return;
  V.t -= dt;
  if (V.t > 0 || voiceBusy()) return;
  V.t = rnd(C.wait); speak();
}

// ---------------------------------------------------------------- for tests and a look at it
/** The state right now. `set`: { mode, off: [ids], eye: seconds, verdict: seconds or a deed's id }. */
export function judgementInfo(set = {}) {
  if (set.mode) mode = set.mode;
  if (set.off) off = new Set(set.off);
  if (set.eye !== undefined) { eye.phase = 'away'; eye.t = set.eye; }
  if (typeof set.verdict === 'number') V.t = set.verdict;
  if (typeof set.verdict === 'string') speak(nextVerdict(set.verdict));
  return {
    on: S.on, off: [...off], gold: gradeU.uGold.value, heat: gradeU.uHeat.value, ash: ash.mesh.visible,
    eye: { phase: eye.phase, x: eye.x, z: eye.z, lid: eye.lid, light: pool.visible ? eyeU.uLight.value : 0, t: eye.t, seen: eye.seen },
    statues: S.on ? statues.map((s) => ({ x: s.g.position.x, z: s.g.position.z, rot: s.g.rotation.y, turn: s.a, shown: s.g.visible })) : [],
    verdict: { t: V.t, speaking: V.speaking, count: V.count, last: V.last, ready: courtReady(), shown: box?.classList.contains('show') ? [...box.children].map((e) => e.textContent) : [] },
  };
}
