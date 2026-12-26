// Seraphfall — torch lighting, shadows and line-of-sight darkness ("fog of war").
//
// Three parts:
//  1. A fixed pool of point lights. Every frame the nearest flames (wall torches, braziers, town
//     lanterns) that the player can currently see borrow a light from the pool and flicker.
//     Only the nearest SHADOW_SLOTS of them cast real shadows. The pool never changes size, so
//     three.js never has to recompile shaders when the player walks around.
//  2. A visibility map: one texel per tile with two channels, R = "in sight right now" and
//     G = "seen before". It is recomputed from the player's tile by casting rays through the grid
//     (walls block, pillars and gates don't). The room the player stands in is always fully lit.
//  3. A global shader patch: every built-in material that uses fog also samples the visibility
//     map at its world position. Visible tiles render normally, remembered tiles fade to a dim,
//     cold, desaturated memory and tiles never seen stay black.
import * as THREE from 'three';
import { G } from './state.js';
import { W, H, T } from './dungeon.js';
import { TOUCH } from './view.js';

export const LIGHT = {
  pool: 6,             // point lights for flames, nearest first
  shadowSlots: 2,      // how many of them cast shadows (cube shadow maps are 6 renders each)
  shadowMap: TOUCH.on ? 256 : 512,
  reach: 22,           // flames farther than this from the player stay dark
  sight: 24,           // line-of-sight radius in tiles
  rays: 540,
  memory: 0.3,         // brightness of remembered tiles (0 = black, 1 = as if lit)
  fadeIn: 7, fadeOut: 2.6,
  kinds: {
    torch:       { color: 0xff8a3a, intensity: 26, distance: 9.5, decay: 1.5 },
    brazier:     { color: 0xff5a1c, intensity: 28, distance: 11, decay: 1.5 },
    brazierGold: { color: 0xffe0a0, intensity: 20, distance: 11, decay: 1.5 },
    lantern:     { color: 0xffa050, intensity: 18, distance: 9, decay: 1.5 },
    candle:      { color: 0xffb868, intensity: 11, distance: 6.5, decay: 1.6 }, // candelabra (dressing.js)
    // forest (ADR 0011): cold, steady light that breathes instead of flickering
    mushroom:    { color: 0x4affd8, intensity: 12, distance: 7.5, decay: 1.5, steady: true },
    moon:        { color: 0xa8c4ff, intensity: 30, distance: 9, decay: 1.4, steady: true },
    // hell's lava pools and falls (lava.js, ADR 0043): a deep red glow that breathes
    lava:        { color: 0xff4810, intensity: 30, distance: 9, decay: 1.4, steady: true },
    // biome portals (portal.js, ADR 0020): steady, coloured like their vortex
    portal_forest: { color: 0x4aff7a, intensity: 16, distance: 8, decay: 1.5, steady: true },
    portal_roots:  { color: 0xffa050, intensity: 16, distance: 8, decay: 1.5, steady: true },
    portal_cellar: { color: 0x5a9aff, intensity: 18, distance: 8, decay: 1.5, steady: true },
    portal_hell:   { color: 0xff4a10, intensity: 22, distance: 9, decay: 1.5 },
    portal_heaven: { color: 0xffe8b0, intensity: 18, distance: 9, decay: 1.5, steady: true },
    // omen fountains (by their omen) and healing springs (by biome), shrines.js, ADR 0085: small and steady
    omen_bloodthirst: { color: 0xff3a4a, intensity: 10, distance: 6, decay: 1.6, steady: true },
    omen_arcane:   { color: 0x5a8aff, intensity: 11, distance: 6, decay: 1.6, steady: true },
    omen_haste:    { color: 0x7affd8, intensity: 10, distance: 6, decay: 1.6, steady: true },
    omen_hoard:    { color: 0xffc23a, intensity: 10, distance: 6, decay: 1.6, steady: true },
    // an awake waypoint pillar's crystal (waypoints.js, ADR 0103)
    waypoint:      { color: 0x6af0ff, intensity: 2.6, distance: 6, decay: 1.6, steady: true },
    spring_forest: { color: 0x4affc8, intensity: 10, distance: 6, decay: 1.6, steady: true },
    spring_cellar: { color: 0x6ac4ff, intensity: 10, distance: 6, decay: 1.6, steady: true },
    spring_hell:   { color: 0xff3a1a, intensity: 11, distance: 6, decay: 1.6, steady: true },
    spring_heaven: { color: 0xcfeaff, intensity: 10, distance: 6, decay: 1.6, steady: true },
  },
};

// Shadow scheduling (ADR 0083). A cube shadow is six renders of every caster around the light, so
// redrawing three of them plus the sun every frame was most of the frame. Torches don't move: their
// shadow map only has to be redrawn while something that moves (the hero, a foe) is near the flame,
// then at half rate (the two shadowed torches take turns), and once in a while for opened chests and
// broken crates. The weak sun of the cellars and hell redraws every other frame. ?shadows=every
// restores the old every-frame behaviour for comparison.
export const SHADOWS = {
  torchEvery: 2,     // frames between redraws of a torch shadow while something moves near it (on the frames the hero light skips)
  moverPad: 1.5,     // a mover this far outside the light's reach still counts (its shadow is long)
  refresh: 0.6,      // seconds: a torch shadow is redrawn at least this often while lit (chests, crates)
  dimSun: 0.35,      // suns weaker than this redraw their shadow only every sunEvery frames
  sunEvery: 2,
  heroEvery: 2,      // the hero's own light: every other frame (its map moves with the hero, so it never goes stale by more than one frame)
};

const params = new URLSearchParams(location.search);
const SHADOW_EVERY = params.get('shadows') === 'every';
const FOW_OFF = params.get('fow') === 'off';
const LIGHTS_OFF = params.get('torches') === 'off';

// ---------------------------------------------------------------- shader patch
const visData = new Uint8Array(W * H * 4);
const visTex = new THREE.DataTexture(visData, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
visTex.magFilter = THREE.LinearFilter; visTex.minFilter = THREE.LinearFilter;
visTex.wrapS = visTex.wrapT = THREE.ClampToEdgeWrapping;
visTex.needsUpdate = true;
const U = {
  uVisMap: { value: visTex },
  uVisSize: { value: new THREE.Vector2(W, H) },
  uVisOn: { value: 0 },
  uVisMem: { value: LIGHT.memory },
  uVisLift: { value: 0 }, // 1 = every tile shows as if in sight (the Archon's opening, opening.js)
  uVisNever: { value: 0 }, // heaven's open sky: tiles never seen show as a hazy memory instead of black
};

const SC = THREE.ShaderChunk;
SC.fog_pars_vertex += `
#ifdef USE_FOG
  varying vec2 vVisXZ;
#endif`;
// world position from the view-space one: the view matrix is rigid, so its inverse is the transpose.
// This works for every vertex shader (instanced, skinned, sprites, points) without touching them.
SC.fog_vertex += `
#ifdef USE_FOG
  vVisXZ = (transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz)).xz;
#endif`;
SC.fog_pars_fragment += `
#ifdef USE_FOG
  varying vec2 vVisXZ;
  uniform sampler2D uVisMap;
  uniform vec2 uVisSize;
  uniform float uVisOn;
  uniform float uVisMem;
  uniform float uVisNever;
  uniform float uVisLift;
#endif`;
SC.fog_fragment += `
#ifdef USE_FOG
  if (uVisOn > 0.5) {
    vec2 vis = texture2D(uVisMap, (vVisXZ + 0.5) / uVisSize).rg;
    vis.g = max(vis.g, uVisNever);
    float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 mem = mix(gl_FragColor.rgb, vec3(lum), 0.65) * vec3(0.6, 0.68, 0.95) * uVisMem;
    // never seen: a dark silhouette tinted like the sky around it (fogColor follows the backdrop)
    gl_FragColor.rgb = mix(mix(fogColor * 0.45, mem, vis.g), gl_FragColor.rgb, max(vis.r, uVisLift));
  }
#endif`;

/** Hand the shared uniforms to a program. Materials with their own onBeforeCompile must call this. */
export function patchVisUniforms(shader) { Object.assign(shader.uniforms, U); }
// every material that doesn't set its own onBeforeCompile gets the uniforms through the prototype
THREE.Material.prototype.onBeforeCompile = function (shader) { patchVisUniforms(shader); };

// ---------------------------------------------------------------- light pool
const pool = [];
export function initLighting(scene) {
  // the hero's light casts shadows too; it hangs behind the hero (main.js), so the hero's own
  // shadow from it falls away from the camera while chests, pillars and enemies get dark sides
  if (G.plight) {
    G.plight.castShadow = true;
    G.plight.shadow.mapSize.set(LIGHT.shadowMap, LIGHT.shadowMap);
    G.plight.shadow.camera.near = 0.15; G.plight.shadow.camera.far = G.plight.distance + 0.5; // nothing past its reach is lit, so nothing there needs a shadow
    G.plight.shadow.bias = -0.003; G.plight.shadow.normalBias = 0.03;
  }
  for (let i = 0; i < LIGHT.pool; i++) {
    const l = new THREE.PointLight(0xff8a3a, 0, 10, 1.5);
    if (i < LIGHT.shadowSlots) {
      l.castShadow = true;
      l.shadow.mapSize.set(LIGHT.shadowMap, LIGHT.shadowMap);
      l.shadow.camera.near = 0.15;
      l.shadow.bias = -0.003; l.shadow.normalBias = 0.03;
    }
    l.position.set(0, -50, 0);
    scene.add(l);
    pool.push({ light: l, src: null });
  }
}

/** The flames that shine right now (position, colour, intensity, distance), for what lights itself: Nightmare's fog. */
export const poolLights = () => pool.map((s) => s.light);
export const visUniforms = U;

// ---------------------------------------------------------------- per-level state
let builtRef = null;
let sources = [];          // { x, y, z, tile, kind, phase }
let lit = new Float32Array(W * H), seen = null;
const target = new Uint8Array(W * H);
let lastTile = -1, lastMap = null, dirty = true;

const isTown = () => !!G.map?.isTown;
const fowActive = () => !FOW_OFF && G.map && !isTown();

function collectSources() {
  sources = [];
  const v = new THREE.Vector3();
  const kindOf = (d) => d.userData.lightKind || (G.biome?.id === 'hell' ? 'brazier' : G.biome?.id === 'heaven' ? 'brazierGold' : G.biome?.id === 'forest' ? 'mushroom' : 'lantern');
  for (const d of G.built?.decor || []) {
    const f = d.userData.flame; if (!f) continue;
    d.updateWorldMatrix(true, true);
    f.getWorldPosition(v);
    const off = d.userData.lightOff || [0, 0];
    const x = v.x + off[0], z = v.z + off[1];
    // the tile that decides whether the flame is in sight: the floor in front of a wall torch
    const tx = Math.round(x + off[0] * 1.2), tz = Math.round(z + off[1] * 1.2);
    sources.push({ x, y: v.y + 0.25, z, tile: Math.max(0, Math.min(H - 1, tz)) * W + Math.max(0, Math.min(W - 1, tx)), kind: kindOf(d), phase: Math.random() * 100, obj: d });
  }
}

function resetLevel() {
  builtRef = G.built; lastTile = -1; lastMap = G.map; dirty = true;
  // the "seen" memory lives on the map so it survives trips to town
  if (!G.map._seen) G.map._seen = new Uint8Array(W * H);
  seen = G.map._seen;
  lit.fill(0);
  if (!fowActive()) lit.fill(1);
  for (let i = 0; i < W * H; i++) { visData[i * 4] = lit[i] * 255; visData[i * 4 + 1] = seen[i] * 255; }
  visTex.needsUpdate = true;
  for (const s of pool) { s.src = null; s.drawn = null; s.light.intensity = 0; }
  collectSources();
}

// ---------------------------------------------------------------- line of sight
function computeSight(px, pz) {
  target.fill(0);
  const g = G.map.grid, rid = G.map.roomId;
  const tx0 = Math.floor(px + 0.5), tz0 = Math.floor(pz + 0.5);
  // the room the player stands in is fully lit, walls included
  const r = G.map.rooms[rid[tz0 * W + tx0]];
  if (r) for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (x >= 0 && y >= 0 && x < W && y < H) target[y * W + x] = 1;
  // rays through the grid: walls stop them (and are lit themselves), everything else lets sight through
  const R = LIGHT.sight, step = 0.33;
  for (let i = 0; i < LIGHT.rays; i++) {
    const a = (i / LIGHT.rays) * Math.PI * 2, dx = Math.cos(a) * step, dz = Math.sin(a) * step;
    let x = px, z = pz;
    for (let d = 0; d < R; d += step) {
      const X = Math.floor(x + 0.5), Z = Math.floor(z + 0.5);
      if (X < 0 || Z < 0 || X >= W || Z >= H) break;
      const k = Z * W + X;
      target[k] = 1;
      if (g[k] === T.WALL) break;
      x += dx; z += dz;
    }
  }
  for (let i = 0; i < W * H; i++) if (target[i]) seen[i] = 1;
}

/** 0..1: how much of the tile under (x, z) the player sees right now (also G.sightAt, for modules dungeon.js imports). */
export function sightAt(x, z) {
  if (!fowActive()) return 1;
  const X = Math.floor(x + 0.5), Z = Math.floor(z + 0.5);
  if (X < 0 || Z < 0 || X >= W || Z >= H) return 0;
  return lit[Z * W + X];
}

// ---------------------------------------------------------------- per frame
const breathe = (s, t) => 0.88 + Math.sin(t * 1.1 + s.phase) * 0.1;
const flick = (s, t) => 0.82 + Math.sin(t * 9.1 + s.phase) * 0.07 + Math.sin(t * 23.7 + s.phase * 1.7) * 0.05 + Math.sin(t * 3.3 + s.phase * 0.3) * 0.06;

// Strong flicker (Chris, 2026-12-20, ADR 0058): in biomes with `flicker` (the cellars) flames swing much
// harder and now and then gutter, a dip of up to half their light for a moment, each flame on its own.
export const FLICKER = { swing: 1.6, gutter: 0.55, gutterAt: 0.7, rate: 4.2, min: 0.25, jitter: 0.07 };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function gutter(s, t) {
  const u = t * FLICKER.rate + s.phase * 13, i = Math.floor(u), f = u - i;
  const a = hash(i + s.phase), b = hash(i + 1 + s.phase), n = a + (b - a) * f * f * (3 - 2 * f);
  return Math.max(0, (n - FLICKER.gutterAt) / (1 - FLICKER.gutterAt));
}
const strongFlick = (s, t, k) => Math.max(FLICKER.min, 0.86 + (flick(s, t) - 0.82) * (1 + FLICKER.swing * k) - gutter(s, t) * FLICKER.gutter * k);

export function updateLighting(dt) {
  if (!G.map || !G.player) return;
  if (G.built !== builtRef || G.map !== lastMap) resetLevel();
  const p = G.player.pos;
  const fow = fowActive();
  U.uVisOn.value = fow ? 1 : 0; U.uVisLift.value = G._openView || 0;
  U.uVisNever.value = G.biome?.islands ? 0.8 : 0;
  U.uVisMem.value = G.biome?.islands ? 0.6 : LIGHT.memory; // the open sky keeps far islands readable

  if (fow) {
    const tile = Math.floor(p.z + 0.5) * W + Math.floor(p.x + 0.5);
    if (tile !== lastTile) { lastTile = tile; computeSight(p.x, p.z); dirty = true; }
    if (dirty) {
      let moving = false;
      const up = Math.min(1, dt * LIGHT.fadeIn), down = Math.min(1, dt * LIGHT.fadeOut);
      for (let i = 0; i < W * H; i++) {
        const tg = target[i], c = lit[i];
        if (c === tg) continue;
        let n = c + (tg - c) * (tg > c ? up : down);
        if (Math.abs(tg - n) < 0.01) n = tg; else moving = true;
        lit[i] = n;
        visData[i * 4] = n * 255; visData[i * 4 + 1] = seen[i] * 255;
      }
      visTex.needsUpdate = true;
      dirty = moving;
    }
    hideUnseen();
  }

  // flames: nearest visible ones borrow lights from the pool
  const t = G.time ?? performance.now() / 1000;
  // G.flameK: the town's lanterns fade by day (weather.js, ADR 0039); 1 everywhere else
  const dimK = (G.biome?.lightK ?? 1) * (1 - 0.85 * (G.skyDim || 0)) * (1 - 0.95 * (G._bossDark || 0)) * (G.flameK ?? 1);
  const cand = [];
  if (!LIGHTS_OFF) for (const s of sources) {
    if (s.obj?.userData.lightMul === 0) continue; // a dormant waypoint takes no light from the pool
    const vis = fow ? lit[s.tile] : 1;
    if (vis < 0.02) continue;
    const d = Math.hypot(s.x - p.x, s.z - p.z);
    if (d > LIGHT.reach) continue;
    s._d = d; s._vis = vis;
    cand.push(s);
  }
  cand.sort((a, b) => a._d - b._d);
  const chosen = cand.slice(0, LIGHT.pool);
  // shadow slots are sticky: a flame keeps its shadow while it is still among the nearest three
  const shadowSlots = pool.slice(0, LIGHT.shadowSlots), plain = pool.slice(LIGHT.shadowSlots);
  const near = chosen.slice(0, LIGHT.shadowSlots + 1);
  for (const s of shadowSlots) if (s.src && !near.includes(s.src)) s.src = null;
  for (const src of chosen.slice(0, LIGHT.shadowSlots)) {
    if (shadowSlots.some((s) => s.src === src)) continue;
    const free = shadowSlots.find((s) => !s.src); if (free) free.src = src;
  }
  const rest = chosen.filter((src) => !shadowSlots.some((s) => s.src === src));
  plain.forEach((s, i) => { s.src = rest[i] || null; });
  scheduleShadows(dt, shadowSlots);
  for (const s of pool) {
    const l = s.light, src = s.src;
    if (!src) { l.intensity = 0; continue; }
    const k = LIGHT.kinds[src.kind] || LIGHT.kinds.torch;
    l.color.setHex(k.color); l.distance = k.distance; l.decay = k.decay;
    l.shadow.camera.far = k.distance;
    const fk = k.steady ? 0 : (G.biome?.flicker || 0), jit = 0.03 + FLICKER.jitter * fk;
    l.position.set(src.x + Math.sin(t * 5.3 + src.phase) * jit, src.y + Math.sin(t * 7.9 + src.phase) * jit * 0.5, src.z + Math.cos(t * 4.7 + src.phase) * jit);
    l.intensity = k.intensity * (k.steady ? breathe(src, t) : fk ? strongFlick(src, t, fk) : flick(src, t)) * src._vis * dimK * (src.obj?.userData.lightMul ?? 1); // lightMul: a spent shrine (ADR 0085)
  }
}

// ---------------------------------------------------------------- shadow scheduling
let frameN = 0;
const moverNear = (x, z, r) => {
  const p = G.player.pos;
  if (Math.hypot(p.x - x, p.z - z) < r + 2) return true; // the hero, and the pet at the hero's heels
  for (const e of G.enemies) {
    if (!e.model || !e.model.group.visible) continue;
    if (Math.hypot(e.pos.x - x, e.pos.z - z) < r + (e.scale || 1)) return true;
  }
  return false;
};
function scheduleShadows(dt, shadowSlots) {
  frameN++;
  const sun = G.sun?.shadow, hero = G.plight?.shadow;
  if (SHADOW_EVERY) {
    if (sun) sun.autoUpdate = true;
    if (hero) hero.autoUpdate = true;
    for (const s of shadowSlots) s.light.shadow.autoUpdate = true;
    return;
  }
  // even frames: the hero's light (and a dim sun), odd frames: the torches, so the work is spread evenly
  if (hero) { hero.autoUpdate = false; hero.needsUpdate = frameN % SHADOWS.heroEvery === 0; }
  if (sun) { sun.autoUpdate = false; sun.needsUpdate = G.sun.intensity >= SHADOWS.dimSun || frameN % SHADOWS.sunEvery === 0; }
  const torchTurn = SHADOWS.torchEvery === 1 || frameN % SHADOWS.torchEvery === 1;
  shadowSlots.forEach((s) => {
    const sh = s.light.shadow; sh.autoUpdate = false;
    s.age = (s.age ?? 0) + dt;
    if (!s.src) { s.drawn = null; return; }
    const k = LIGHT.kinds[s.src.kind] || LIGHT.kinds.torch;
    const near = moverNear(s.src.x, s.src.z, k.distance + SHADOWS.moverPad);
    let need = s.drawn !== s.src || s.age >= SHADOWS.refresh;
    // a mover near the flame: redraw at the shared half rate, and once more after it has left
    if (!need && (near || s.wasNear)) need = torchTurn;
    s.wasNear = near;
    if (need) { sh.needsUpdate = true; s.drawn = s.src; s.age = 0; }
  });
}

// enemies in the dark are hidden (the shader would only draw them as black shapes anyway)
function hideUnseen() {
  for (const e of G.enemies) {
    if (e.isBoss || !e.model) continue;
    const show = e.dead || sightAt(e.pos.x, e.pos.z) > 0.15;
    e.model.group.visible = show;
    if (!show) { if (e.bar) e.bar.visible = false; if (e.plate) e.plate.visible = false; }
  }
}

/** Debug: { sources, lit lights, visible tiles }. */
export function lightingInfo() {
  let n = 0; for (let i = 0; i < W * H; i++) if (lit[i] > 0.5) n++;
  return { sources: sources.length, active: pool.filter((s) => s.src).length, shadowed: pool.slice(0, LIGHT.shadowSlots).filter((s) => s.src).length, visibleTiles: n, fow: fowActive() };
}
G.sightAt = sightAt;
