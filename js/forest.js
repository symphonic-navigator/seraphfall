// Seraphfall — the forest biome (depths 1-2), see docs/adr/0011-forest-biomes-and-transition-depths.md.
//
//   depth 1  The Moonless Wood:  a night forest. Giant trunks and root walls instead of masonry,
//            moonlight falling through gaps in the canopy, fireflies, glowing mushrooms, ground mist.
//   depth 2  The Root Hollows:   the caves beneath the forest. Walls of earth and huge tangled roots,
//            glowing mushrooms, old bones, and the masonry of the cellars below breaking through:
//            flagstone patches, broken wall stubs with lanterns (the transition into depth 3).
//
// Two parts: `shapeOrganicRoom` rounds rooms while the map is generated (dungeon.js tryGenerate),
// `buildForestDecor` dresses a built level. All build-time randomness uses Math.random, which
// loadLevel seeds (autosave rebuilds depths from a seed, ADR 0008).
import * as THREE from 'three';
import { rand, randi } from './data.js';
import { toon, toonC, basicC, GEO, part } from './gfx.js';
import { texMat } from './textures.js';
import { makeWallTorch } from './dungeon.js';
import { getModel } from './assets.js';
import { G } from './state.js';

// ---------------------------------------------------------------- tuning
export const FOREST = {
  roomNoise: 0.22,        // how ragged a room's rim is (0 = perfect ellipse)
  corridorWobble: 0.55,   // chance per corridor step to widen it by a tile on one side
  trunkChance: 0.2,       // per tall wall tile: a giant trunk grows here (depth 1)
  trunkGap: 2.5,          // trunks keep at least this far apart
  trunkHeight: [4.5, 7.5],
  trunkRadius: [0.45, 0.85],
  moonShafts: 0.6,        // chance per room of a moonlit clearing (depth 1)
  fireflies: [10, 22],    // per room (depth 1), fewer in the hollows
  mushrooms: 0.55,        // chance per room of a glowing cluster (hollows: two)
  masonry: 0.45,          // hollows: chance per room of cellar masonry breaking through
};

// ---------------------------------------------------------------- generation
/**
 * Carve a room as a noisy ellipse inside its rectangle instead of the full rectangle.
 * The centre cross (where corridors arrive) is always floor, so connectivity is unchanged.
 */
export function shapeOrganicRoom(r, grid, roomId, W, FLOOR, amp = FOREST.roomNoise) {
  const harm = [rand(0, 6.28), rand(0, 6.28), rand(0, 6.28)];
  const hx = r.w / 2, hy = r.h / 2, cx = r.x + hx, cy = r.y + hy;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
    const dx = (x + 0.5 - cx) / hx, dy = (y + 0.5 - cy) / hy;
    const a = Math.atan2(dy, dx);
    const edge = 1.08 + amp * (0.5 * Math.sin(2 * a + harm[0]) + 0.3 * Math.sin(3 * a + harm[1]) + 0.2 * Math.sin(5 * a + harm[2]));
    const cross = Math.abs(x + 0.5 - cx) < 1.6 || Math.abs(y + 0.5 - cy) < 1.6;
    if (dx * dx + dy * dy < edge * edge || cross) { grid[y * W + x] = FLOOR; roomId[y * W + x] = r.id; }
  }
}

/** Extra tiles around a corridor step so paths meander in width like animal trails.
 *  `lo`/`hi` are the corridor's outermost tile offsets from its centre line (dungeon.js corridorSpan). */
export function wobbleOffsets(x, y, lo = 0, hi = 1) {
  if (Math.random() > FOREST.corridorWobble) return null;
  const s = Math.sin(x * 0.37 + y * 0.23) + Math.sin(x * 0.11 - y * 0.29);
  return s > 0 ? [[lo - 1, 0], [0, lo - 1]] : [[hi + 1, 0], [0, hi + 1]];
}

// ---------------------------------------------------------------- cutaway
// Trunks and canopies are tall: whatever of them stands between the camera and the hero is cut away
// (screen-door dither, then fully open), so the hero and the fight around it never vanish behind a tree.
// Shadows still fall.
// How far around the hero canopies open up (m). It was 3.2 (just the hero), which hid casters and dryads that
// keep 5-8 m away under the crowns, and their shots with them: depth 1 played blind (ADR 0014).
const FOREST_CUT_R = 9;
const CUT = { uCutP: { value: new THREE.Vector3() }, uCutC: { value: new THREE.Vector3(1, 1, 1).normalize() }, uCutR: { value: FOREST_CUT_R } };
const cutCache = new Map();
function cutaway(base) {
  if (cutCache.has(base)) return cutCache.get(base);
  const m = base.clone();
  const prev = base.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    Object.assign(sh.uniforms, CUT);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 cw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cw = instanceMatrix * cw;
          #endif
          vCutW = (modelMatrix * cw).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;\nuniform vec3 uCutP, uCutC;\nuniform float uCutR;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vCutW.y > 1.1) {
          vec2 gp = vCutW.xz - uCutC.xz * (vCutW.y / uCutC.y);
          float d = length(gp - uCutP.xz);
          if (d < uCutR * 0.72) discard;
          if (d < uCutR && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;
        }`);
  };
  m.customProgramCacheKey = () => 'forestCut|' + (base.customProgramCacheKey?.() ?? '');
  cutCache.set(base, m);
  return m;
}
const camDir = new THREE.Vector3();
function updateCutaway() {
  if (!G.player || !G.camera) return;
  CUT.uCutP.value.copy(G.player.pos);
  G.camera.getWorldDirection(camDir);
  CUT.uCutC.value.copy(camDir).negate();
}

// ---------------------------------------------------------------- shared geometry
const trunkGeo = new THREE.CylinderGeometry(0.62, 1, 1, 12, 1, true).translate(0, 0.5, 0);
const flareGeo = new THREE.ConeGeometry(1, 1, 12, 1, true).translate(0, 0.5, 0);
const canopyGeo = new THREE.IcosahedronGeometry(1, 1);
const rootGeo = new THREE.CylinderGeometry(0.5, 1, 1, 7).translate(0, 0.5, 0);
const outline = new THREE.MeshBasicMaterial({ color: 0x0a0806, side: THREE.BackSide });

// many identical meshes as one instanced mesh (+ an instanced inverted-hull outline)
function instanced(group, geo, mat, mats, { shadow = true, outlined = true, cut = false } = {}) {
  if (!mats.length) return;
  const im = new THREE.InstancedMesh(geo, cut ? cutaway(mat) : mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = shadow; im.receiveShadow = true;
  group.add(im);
  if (outlined) {
    const o = new THREE.InstancedMesh(geo, cut ? cutaway(outline) : outline, mats.length);
    const s = new THREE.Matrix4();
    mats.forEach((m, i) => { s.copy(m).multiply(new THREE.Matrix4().makeScale(1.06, 1.0, 1.06)); o.setMatrixAt(i, s); });
    group.add(o);
  }
}
const mtx = (x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// ---------------------------------------------------------------- light sources (lighting.js reads userData)
function mushroomCluster(scale = 1) {
  const g = new THREE.Group(), model = getModel('prop_mushrooms', 0.62 * scale);
  if (model) { model.rotation.y = rand(0, 6.28); g.add(model); }
  const stem = toonC(0xd8d4c0), cap = toonC(0x3ad8c0, 0x1ab0a0, 1.2), cap2 = toonC(0x8affc0, 0x4ae090, 1.0);
  for (let i = 0, n = model ? 0 : randi(3, 6); i < n; i++) {
    const h = rand(0.12, 0.4) * scale, r = rand(0.07, 0.16) * scale;
    const x = rand(-0.3, 0.3) * scale, z = rand(-0.3, 0.3) * scale;
    g.add(part(GEO.cyl, stem, r * 0.3, h, r * 0.3, x, h / 2, z, false));
    const c = new THREE.Mesh(GEO.sphere, Math.random() < 0.5 ? cap : cap2); c.scale.set(r, r * 0.45, r); c.position.set(x, h, z); g.add(c);
  }
  const glow = new THREE.Mesh(GEO.circle, basicC(0x3affd0, 0.18, true)); glow.scale.setScalar(0.9 * scale); glow.position.y = 0.02; g.add(glow);
  const f = new THREE.Object3D(); f.position.y = 0.35; g.add(f); // the light hangs just above the caps
  g.userData.flame = f; g.userData.lightKind = 'mushroom';
  return g;
}

function moonShaft(cx, cz, decor, group) {
  const rad = rand(1.2, 1.9);
  const shaftMat = new THREE.MeshBasicMaterial({ color: 0xb8d0ff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.7, rad, 10, 20, 1, true), shaftMat);
  shaft.position.set(cx, 5, cz); shaft.rotation.z = 0.12; group.add(shaft);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(rad, 28).rotateX(-Math.PI / 2), basicC(0xc8dcff, 0.22, true));
  pool.position.set(cx, 0.014, cz); group.add(pool);
  const holder = new THREE.Group(); holder.position.set(cx, 0, cz);
  holder.userData.shaft = shaft; holder.userData.pool = pool; holder.userData.shaftOpacity = 0.12;
  const f = new THREE.Object3D(); f.position.y = 3.2; holder.add(f);
  holder.userData.flame = f; holder.userData.lightKind = 'moon';
  group.add(holder); decor.push(holder);
}

// drifting, blinking fireflies over a room (one Points object per room)
function fireflies(r, n, group, decor, color = 0xd8ff6a) {
  const pos = new Float32Array(n * 3), seed = [];
  for (let i = 0; i < n; i++) seed.push([rand(r.x + 1, r.x + r.w - 1), rand(0.4, 2.2), rand(r.y + 1, r.y + r.h - 1), rand(0, 6.28), rand(0.3, 0.9)]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size: 0.13, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; group.add(pts);
  const holder = new THREE.Object3D();
  holder.userData.anim = (t) => {
    for (let i = 0; i < n; i++) {
      const [x, y, z, ph, sp] = seed[i];
      pos[i * 3] = x + Math.sin(t * sp + ph) * 0.9;
      pos[i * 3 + 1] = y + Math.sin(t * sp * 1.7 + ph * 2) * 0.35;
      pos[i * 3 + 2] = z + Math.cos(t * sp * 0.8 + ph) * 0.9;
    }
    geo.attributes.position.needsUpdate = true;
    mat.opacity = 0.65 + 0.35 * Math.sin(t * 2.3);
  };
  decor.push(holder);
}

// ground mist: a few large, slowly breathing patches with soft edges
let softTex = null;
function soft() {
  if (softTex) return softTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  return (softTex = new THREE.CanvasTexture(c));
}
function mist(r, group, decor, color) {
  for (let i = 0, n = randi(1, 2); i < n; i++) {
    const m = new THREE.Mesh(GEO.circle, new THREE.MeshBasicMaterial({ color, map: soft(), transparent: true, opacity: 0.1, depthWrite: false }));
    const s = rand(2.5, 4); m.scale.set(s, 1, s * rand(0.6, 1));
    m.position.set(rand(r.x + 2, r.x + r.w - 2), rand(0.25, 0.5), rand(r.y + 2, r.y + r.h - 2));
    group.add(m);
    const ph = rand(0, 6.28), base = m.position.clone();
    const holder = new THREE.Object3D();
    holder.userData.anim = (t) => { m.material.opacity = 0.07 + 0.05 * Math.sin(t * 0.4 + ph); m.position.x = base.x + Math.sin(t * 0.1 + ph) * 0.8; };
    decor.push(holder);
  }
}

function bones(x, z, group) {
  const bone = toonC(0xe6dcc4);
  for (let i = 0, n = randi(2, 4); i < n; i++) {
    const b = part(GEO.cyl, bone, 0.03, rand(0.3, 0.55), 0.03, x + rand(-0.4, 0.4), 0.04, z + rand(-0.4, 0.4), false);
    b.rotation.z = Math.PI / 2; b.rotation.y = rand(0, 3.14); group.add(b);
  }
  if (Math.random() < 0.6) { const sk = part(GEO.sphere, bone, 0.13, 0.12, 0.15, x, 0.1, z); sk.rotation.y = rand(0, 6.28); group.add(sk); }
}

function fern(x, z, group, mat) {
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(GEO.cone, mat); f.scale.set(0.06, rand(0.45, 0.7), 0.16);
    f.position.set(x, 0.2, z); f.rotation.set(rand(0.6, 1.0), (i / 5) * 6.28 + rand(-0.2, 0.2), 0, 'YXZ'); group.add(f);
  }
}

// ---------------------------------------------------------------- level dressing
/**
 * Dress a forest level. `walls` / `lows` are the tall and low (camera-side) wall tiles per region.
 * Only tall walls (away from the camera) grow trunks, so nothing tall hides the fight.
 */
export function buildForestDecor(map, biome, group, decor, walls, W, T) {
  const g = map.grid;
  const roots = biome.variant === 'roots';
  const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < W && g[y * W + x] === T.FLOOR;
  const trunkMat = roots ? texMat('roots', 'wall', { color: 0xc8b8a8, flat: 0x3a2a1e, scale: 0.5 }) : texMat('forest', 'wall', { color: 0xd0c8bc, flat: 0x3a3022, scale: 0.6 });
  const leafMat = texMat('town', 'leaves', { color: 0x4a6a54, flat: 0x1a2a1a, uv: 'mesh', repeat: [2, 2] });

  // giant trunks (depth 1) / root columns (depth 2) on the tall walls, with roots fanning onto the floor
  const trunks = [], flares = [], canopy = [], rootArcs = [], placed = [];
  for (const list of walls) for (const [x, y] of list) {
    if (Math.random() > FOREST.trunkChance * (roots ? 0.8 : 1)) continue;
    if (placed.some(([px, py]) => Math.hypot(px - x, py - y) < FOREST.trunkGap)) continue;
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => isFloor(x + dx, y + dy));
    if (!near.length) continue;
    placed.push([x, y]);
    const r = rand(...FOREST.trunkRadius), h = roots ? 2.2 : rand(...FOREST.trunkHeight), ry = rand(0, 6.28);
    trunks.push(mtx(x, 0, y, r, h, r, ry, rand(-0.05, 0.05), rand(-0.05, 0.05)));
    flares.push(mtx(x, 0, y, r * 1.7, r * 1.9, r * 1.7, ry));
    if (!roots) canopy.push(mtx(x + rand(-0.5, 0.5), h + rand(0.2, 0.8), y + rand(-0.5, 0.5), rand(2, 3), rand(1.2, 1.8), rand(2, 3), rand(0, 6.28)));
    // two or three roots crawling out onto the floor
    for (const [dx, dy] of near) for (let k = 0, n = randi(1, 2); k < n; k++) {
      const a = Math.atan2(dx, dy) + rand(-0.6, 0.6), len = rand(0.9, 1.7);
      rootArcs.push(mtx(x + Math.sin(a) * r * 0.6, 0.02, y + Math.cos(a) * r * 0.6, rand(0.1, 0.18), len, rand(0.1, 0.16), a, Math.PI / 2 - 0.12));
    }
  }
  instanced(group, trunkGeo, trunkMat, trunks, { cut: true });
  instanced(group, flareGeo, trunkMat, flares, { outlined: false, cut: true });
  instanced(group, rootGeo, trunkMat, rootArcs, { shadow: false });
  instanced(group, canopyGeo, leafMat, canopy, { shadow: false, cut: true });
  const cutter = new THREE.Object3D(); cutter.userData.anim = updateCutaway; decor.push(cutter);

  // per room dressing
  const fernMat = toonC(roots ? 0x3a4a3a : 0x2e5a32);
  const stone = texMat('cellar', 'floor', { color: 0xc8c0b0, flat: 0x8a7a60, scale: 0.25 });
  const brick = texMat('cellar', 'wall', { flat: 0x8a6c4c });
  for (const r of map.rooms) {
    if (r.boss) continue;
    if (!roots && !r.start && Math.random() < FOREST.moonShafts) moonShaft(r.x + rand(2, Math.max(2.1, r.w - 2)), r.y + rand(2, Math.max(2.1, r.h - 2)), decor, group);
    fireflies(r, roots ? randi(4, 9) : randi(...FOREST.fireflies), group, decor, roots ? 0x7affe0 : 0xd8ff6a);
    mist(r, group, decor, roots ? 0x9a8a7a : 0xa8c0d8);
    // glowing mushrooms near the rim (never in the middle of the fight)
    for (let k = 0, n = roots ? 2 : 1; k < n; k++) {
      if (Math.random() > FOREST.mushrooms * (roots ? 1.4 : 1)) continue;
      for (let t = 0; t < 12; t++) {
        const x = randi(r.x, r.x + r.w - 1), y = randi(r.y, r.y + r.h - 1);
        if (!isFloor(x, y)) continue;
        const wallNear = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g[(y + dy) * W + x + dx] === T.WALL);
        if (!wallNear) continue;
        const m = mushroomCluster(rand(0.9, 1.4)); m.position.set(x, 0, y); group.add(m); decor.push(m);
        break;
      }
    }
    // ferns and stones along the rim, bones in the hollows
    for (let k = 0, n = randi(3, 7); k < n; k++) {
      const x = randi(r.x, r.x + r.w - 1), y = randi(r.y, r.y + r.h - 1);
      if (!isFloor(x, y) || Math.hypot(x - r.cx, y - r.cy) < Math.min(r.w, r.h) * 0.32) continue;
      if (roots && Math.random() < 0.45) bones(x + rand(-0.3, 0.3), y + rand(-0.3, 0.3), group);
      else if (Math.random() < 0.7) fern(x + rand(-0.3, 0.3), y + rand(-0.3, 0.3), group, fernMat);
      else group.add(part(GEO.sphereLo, toonC(0x5a5a50), rand(0.15, 0.3), rand(0.1, 0.2), rand(0.15, 0.3), x + rand(-0.3, 0.3), 0.05, y + rand(-0.3, 0.3)));
    }
    // the transition: masonry of the cellars below breaks through the roots
    if (roots && !r.start && Math.random() < FOREST.masonry) {
      const cx = Math.floor(r.cx) + randi(-2, 2), cy = Math.floor(r.cy) + randi(-2, 2);
      for (let k = 0, n = randi(4, 9); k < n; k++) {
        const x = cx + randi(-2, 2), y = cy + randi(-2, 2);
        if (!isFloor(x, y)) continue;
        const slab = part(GEO.box, stone, rand(0.7, 0.95), 0.06, rand(0.7, 0.95), x, 0.015, y, false); slab.rotation.y = rand(-0.15, 0.15); slab.receiveShadow = true; group.add(slab);
      }
      // a broken wall stub against the rim, sometimes with a lantern still burning
      for (let t = 0; t < 14; t++) {
        const x = randi(r.x, r.x + r.w - 1), y = randi(r.y, r.y + r.h - 1);
        if (!isFloor(x, y)) continue;
        const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => g[(y + dy) * W + x + dx] === T.WALL);
        if (!side) continue;
        const sx = x + side[0] * 0.55, sz = y + side[1] * 0.55;
        const stub = part(GEO.box, brick, side[0] ? 0.35 : rand(1.2, 1.8), rand(0.8, 1.5), side[1] ? 0.35 : rand(1.2, 1.8), sx, 0.5, sz); group.add(stub);
        if (Math.random() < 0.7) {
          const l = makeWallTorch(-side[0], -side[1]); l.position.x += sx + side[0] * 0.325; l.position.z += sz + side[1] * 0.325; group.add(l); decor.push(l); // on the stub's face
        }
        break;
      }
    }
  }
}

/** Tree trunk (depth 1) or root column (depth 2) standing in for a pillar. */
export function makeForestPillar(biome, x, y) {
  const g = new THREE.Group();
  const roots = biome.variant === 'roots';
  const mat = roots ? texMat('roots', 'wall', { color: 0xc8b8a8, flat: 0x3a2a1e, scale: 0.5 }) : texMat('forest', 'wall', { color: 0xd0c8bc, flat: 0x3a3022, scale: 0.6 });
  // a lone trunk in a clearing; it rises out of view (no canopy: the fight stays readable)
  const h = roots ? 2.4 : rand(3.5, 5);
  const t = new THREE.Mesh(trunkGeo, cutaway(mat)); t.scale.set(0.42, h, 0.42); t.castShadow = true; g.add(t);
  const f = new THREE.Mesh(flareGeo, mat); f.scale.set(0.75, 0.8, 0.75); f.castShadow = true; g.add(f);
  if (roots) {
    const m = mushroomCluster(0.8); m.position.set(0.35, 0.9, 0.2); m.rotation.z = -0.4; g.add(m);
  }
  g.position.set(x, 0, y);
  return g;
}
