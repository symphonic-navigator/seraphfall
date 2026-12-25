// Seraphfall — heaven (depths 7-8) as floating marble islands over a sea of clouds.
// See docs/adr/0012-heaven-floating-islands.md.
//
// Halls are round marble islands with a rock mass hanging beneath them, the corridors between them are
// bridges of light. There are no walls: the grid still has its WALL ring around every floor tile, so the
// hero cannot fall off (invisible edges), and gameplay, pathing and line of sight are unchanged.
// Around and below the paths: slowly turning golden rings of the celestial machinery, drifting cloud
// banks, floating debris with broken columns, and rifts where the void breaks through (they close as
// heaven is cleansed).
//
// `buildHeavenLevel` replaces the floor/wall instancing of dungeon.js buildLevel for biomes with
// `islands: true`; `buildHeavenDecor` dresses the sky. Build-time randomness uses Math.random, which
// loadLevel seeds (autosave rebuilds depths from a seed, ADR 0008).
import * as THREE from 'three';
import { rand, randi, BIOMES } from './data.js';
import { toon, basicC, GEO } from './gfx.js';
import { texMat } from './textures.js';
import { G } from './state.js';

// ---------------------------------------------------------------- tuning
export const HEAVEN = {
  roomNoise: 0.1,           // islands are rounder than forest clearings
  rimDepth: 0.9,            // marble slab thickness at an island's rim
  rockDepth: [3.5, 7.5],    // how far the rock mass hangs below an island
  rings: [7, 11],           // golden rings of the celestial machinery per depth
  ringY: [-8, -2.5],
  clouds: 46,               // cloud banks drifting below the paths
  cloudY: [-10, -2.2],
  rifts: [6, 9],            // void rifts in the sky between the islands
  floorRifts: 0.45,         // chance per hall of a rift cracking its floor
  debris: [10, 16],         // floating rocks, some carrying broken columns
  bridge: { clean: 0xffe9b0, corrupt: 0xa060ff, opacity: 0.62 },
};

const uTime = { value: 0 };
const cA = new THREE.Color(), cB = new THREE.Color();

// ---------------------------------------------------------------- shared geometry
const tileGeo = new THREE.BoxGeometry(1, 0.3, 1).translate(0, -0.15, 0);
const rimGeo = new THREE.BoxGeometry(1, HEAVEN.rimDepth, 1).translate(0, -HEAVEN.rimDepth / 2, 0);
const trimGeo = new THREE.BoxGeometry(1.04, 0.07, 1.04).translate(0, -0.07, 0);
const bridgeGeo = new THREE.PlaneGeometry(1.02, 1.02).rotateX(-Math.PI / 2).translate(0, 0.008, 0);
const railGeo = new THREE.BoxGeometry(1, 0.05, 0.07);

// A jagged, downward-pointing rock mass (top face at y = 0, tip at y = -1), irregular per seed.
function rockGeo() {
  const g = new THREE.ConeGeometry(1, 1, 11, 4, false);
  g.rotateX(Math.PI).translate(0, -0.5, 0);
  const p = g.attributes.position, v = new THREE.Vector3();
  const ph = [rand(0, 6.28), rand(0, 6.28)];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (v.y > -0.001) continue; // keep the top flush with the floor
    const a = Math.atan2(v.z, v.x), k = 1 + 0.16 * Math.sin(a * 3 + ph[0]) + 0.1 * Math.sin(a * 5 + ph[1]) + rand(-0.12, 0.12);
    v.x *= k; v.z *= k; v.y *= 1 + rand(-0.1, 0.15);
    // the tip wanders off centre a little
    v.x += -v.y * 0.15 * Math.cos(ph[0]); v.z += -v.y * 0.15 * Math.sin(ph[1]);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Bridges of light: a translucent glow with a slow wave of brightness running along the paths.
function bridgeMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: HEAVEN.bridge.corrupt, transparent: true, opacity: HEAVEN.bridge.opacity, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    THREE.Material.prototype.onBeforeCompile(sh); // visibility uniforms (lighting.js)
    sh.uniforms.uTime = uTime;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\nuniform float uTime;')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        { float w = sin((vVisXZ.x + vVisXZ.y) * 0.9 - uTime * 2.4);
          vec2 cell = fract(vVisXZ + 0.5) - 0.5;
          float seam = smoothstep(0.42, 0.5, max(abs(cell.x), abs(cell.y)));
          gl_FragColor.rgb *= 0.75 + 0.45 * smoothstep(0.55, 1.0, w) + 0.1 * seam; }
        #endif
        #include <fog_fragment>`);
  };
  m.customProgramCacheKey = () => 'heavenBridge';
  return m;
}

/**
 * Builds the islands and bridges of a heaven depth into `group` (called from dungeon.js buildLevel).
 * `floors[r]` are the floor tiles of region r (last region = corridors), `mats[r]` its materials,
 * which the cleansing in main.js recolours (floor, wall = rock, cap = gold trim).
 */
export function buildHeavenLevel(map, group, mats, floors, W, T) {
  const g = map.grid, nReg = mats.length;
  const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < W && (g[y * W + x] === T.FLOOR || g[y * W + x] === T.PILLAR);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  const inst = (geo, mat, list, place, opts = {}) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((t, i) => { place(t, m4); im.setMatrixAt(i, m4); if (opts.vary) { const v = 0.94 + Math.random() * 0.08; im.setColorAt(i, c.setRGB(v, v, v)); } });
    im.receiveShadow = opts.receive ?? true; im.castShadow = !!opts.cast;
    if (opts.order != null) im.renderOrder = opts.order;
    group.add(im);
    return im;
  };
  const at = ([x, y], m) => m.makeTranslation(x, 0, y);

  for (let r = 0; r < nReg - 1; r++) {
    const list = floors[r]; if (!list.length) continue;
    // rim tiles (next to the void) are thick slabs with a gold trim, the rest plain floor
    const rim = [], inner = [];
    for (const t of list) {
      const [x, y] = t;
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !isFloor(x + dx, y + dy)) { edge = true; break; }
      (edge ? rim : inner).push(t);
    }
    inst(tileGeo, mats[r].floor, inner, at, { vary: true });
    inst(rimGeo, mats[r].floor, rim, at, { vary: true });
    inst(trimGeo, mats[r].cap, rim, at, { receive: false });
  }

  // the corridors are bridges of light, with thin rails glowing along their edges
  const bridgeMat = bridgeMaterial();
  const railMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const corr = floors[nReg - 1];
  inst(bridgeGeo, bridgeMat, corr, at, { receive: false, order: 2 });
  const rails = [];
  for (const [x, y] of corr) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const X = x + dx, Y = y + dy;
    if (X < 0 || Y < 0 || X >= W || Y >= W || g[Y * W + X] !== T.WALL) continue;
    rails.push([x + dx * 0.5, y + dy * 0.5, dx !== 0]);
  }
  const railIm = inst(railGeo, railMat, rails, ([x, y, alongZ], m) => {
    m.makeRotationY(alongZ ? Math.PI / 2 : 0); m.setPosition(x, 0.06, y);
  }, { receive: false, order: 3 });

  // a rock mass hangs beneath every island (and a smaller one beside it, for a ragged silhouette)
  const variants = [rockGeo(), rockGeo(), rockGeo()];
  for (const r of map.rooms) {
    if (!floors[r.id]?.length) continue;
    const mat = mats[r.id].wall;
    const sx = r.w / 2 * (r.boss ? 1.05 : 0.92), sz = r.h / 2 * (r.boss ? 1.05 : 0.92);
    const depth = rand(...HEAVEN.rockDepth) * (0.7 + 0.3 * Math.min(1, (r.w + r.h) / 22));
    const rock = new THREE.Mesh(variants[randi(0, 2)], mat);
    rock.scale.set(sx, depth, sz); rock.position.set(r.cx - 0.5, -0.25, r.cy - 0.5); rock.rotation.y = rand(0, 6.28);
    rock.receiveShadow = true; group.add(rock);
    const s = rand(0.35, 0.55);
    const rock2 = new THREE.Mesh(variants[randi(0, 2)], mat);
    const a = rand(0, 6.28);
    rock2.scale.set(sx * s, depth * rand(0.5, 0.8), sz * s);
    rock2.position.set(r.cx - 0.5 + Math.cos(a) * sx * 0.45, -0.3, r.cy - 0.5 + Math.sin(a) * sz * 0.45);
    group.add(rock2);
  }

  return { bridgeMat, railMat, railIm };
}

// ---------------------------------------------------------------- sky dressing
let cloudTex = null;
function cloudTexture() {
  if (cloudTex) return cloudTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  // a puffy bank: many soft blobs, denser in the middle
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * 6.28, d = Math.pow(Math.random(), 0.7) * 80;
    const px = 128 + Math.cos(a) * d * 1.15, py = 128 + Math.sin(a) * d * 0.75, r = 26 + Math.random() * 38 * (1 - d / 110);
    const gr = x.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  }
  cloudTex = new THREE.CanvasTexture(c); cloudTex.colorSpace = THREE.SRGBColorSpace;
  return cloudTex;
}

// a jagged tear (a lens with ragged edges), lying flat
function riftShape(len, wid) {
  const s = new THREE.Shape(), n = 9;
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, x = (t - 0.5) * len; pts.push([x, Math.sin(t * Math.PI) * wid * (0.5 + Math.random() * 0.7)]); }
  for (let i = n - 1; i > 0; i--) { const t = i / n, x = (t - 0.5) * len + rand(-0.2, 0.2); pts.push([x, -Math.sin(t * Math.PI) * wid * (0.4 + Math.random() * 0.7)]); }
  s.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

/**
 * Dresses the sky around a heaven depth: rings, clouds, rifts, debris. All of it ignores fog and the
 * line-of-sight darkness (it is the sky, not the level), but follows cleansing, the Archon's darkness
 * and the Darkness omen through one animation hook.
 */
export function buildHeavenDecor(map, group, decor, mats, floors, W, T, parts) {
  const g = map.grid;
  // distance (in tiles, capped) from every tile to the nearest floor, to place things in the open sky
  const far = new Uint8Array(W * W).fill(9);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    if (g[y * W + x] !== T.FLOOR && g[y * W + x] !== T.PILLAR) continue;
    for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= W) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy)); if (d < far[Y * W + X]) far[Y * W + X] = d;
    }
  }
  // the inhabited part of the map (the boss depth only uses 64 x 64)
  let x0 = W, y0 = W, x1 = 0, y1 = 0;
  for (const r of map.rooms) { x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h); }
  x0 -= 10; y0 -= 10; x1 += 10; y1 += 10;
  const openSpot = (minFar) => {
    for (let i = 0; i < 200; i++) {
      const x = randi(Math.max(0, x0), Math.min(W - 1, x1)), y = randi(Math.max(0, y0), Math.min(W - 1, y1));
      if (far[y * W + x] >= minFar) return [x, y];
    }
    return null;
  };
  const anims = [];

  // --- the celestial machinery: nested golden rings turning on different axes
  const gold = toon(0xf0c850, { emissive: 0x806020, emissiveIntensity: 0.5, fog: false });
  const goldDim = toon(0xc89a40, { emissive: 0x402a08, emissiveIntensity: 0.4, fog: false });
  const beadMat = new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false });
  for (let i = 0, n = randi(...HEAVEN.rings); i < n; i++) {
    const spot = openSpot(4); if (!spot) break;
    const R = rand(1.8, 4.2), y = rand(...HEAVEN.ringY);
    const root = new THREE.Group(); root.position.set(spot[0], y, spot[1]);
    const gimbals = [];
    let parent = root;
    for (let k = 0, nk = randi(2, 3); k < nk; k++) {
      const r = R * (1 - k * 0.22);
      const gim = new THREE.Group();
      gim.rotation.set(rand(0, 3.14), rand(0, 3.14), rand(0, 3.14));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07 + R * 0.012, 6, 56), k ? goldDim : gold);
      gim.add(ring);
      // studs of light around the ring (eyes, while heaven is corrupted)
      const nb = 8 + k * 4, beads = new THREE.InstancedMesh(GEO.sphereLo, beadMat, nb), bm = new THREE.Matrix4(), bs = 0.08 + R * 0.01;
      for (let b = 0; b < nb; b++) { const a = (b / nb) * Math.PI * 2; beads.setMatrixAt(b, bm.makeScale(bs, bs, bs).setPosition(Math.cos(a) * r, Math.sin(a) * r, 0)); }
      gim.add(beads);
      parent.add(gim); parent = gim;
      gimbals.push({ g: gim, ax: ['x', 'y', 'z'][randi(0, 2)], sp: rand(0.05, 0.18) * (Math.random() < 0.5 ? -1 : 1) });
    }
    // a heart of light in the middle of some of them
    if (Math.random() < 0.5) { const core = new THREE.Mesh(GEO.sphere, beadMat); core.scale.setScalar(R * 0.12); root.add(core); }
    group.add(root); root.userData.sky = 'ring'; // sky: what the collapse of heaven does with it (opening.js)
    const y0 = root.position.y;
    anims.push((t, dt) => { const sink = root.userData.sink || 0; root.position.y = y0 - sink; for (const q of gimbals) q.g.rotation[q.ax] += q.sp * dt * (1 + sink); });
  }

  // --- cloud banks drifting far below
  const cloudMat = new THREE.MeshBasicMaterial({ map: cloudTexture(), color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  const clouds = [];
  for (let i = 0; i < HEAVEN.clouds; i++) {
    const m = new THREE.Mesh(GEO.plane, cloudMat);
    const s = rand(7, 17); m.scale.set(s * rand(1.2, 1.8), 1, s);
    m.position.set(rand(x0, x1), rand(...HEAVEN.cloudY), rand(y0, y1));
    m.rotation.y = rand(-0.3, 0.3); m.renderOrder = -1;
    group.add(m); m.userData.sky = 'cloud'; clouds.push({ m, v: rand(0.12, 0.35) });
  }
  anims.push((t, dt) => {
    for (const c of clouds) { c.m.position.x += c.v * dt; if (c.m.position.x > x1 + 8) c.m.position.x = x0 - 8; }
  });

  // --- rifts where the void breaks through: black tears rimmed with violet light
  const voidMat = new THREE.MeshBasicMaterial({ color: 0x040008, fog: false });
  const riftGlow = new THREE.MeshBasicMaterial({ color: 0xa040ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const riftHalo = new THREE.MeshBasicMaterial({ color: 0x6a20c0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const shardMat = toon(0x1a0a24, { emissive: 0x5a1890, emissiveIntensity: 0.6, fog: false });
  const rifts = [];
  for (let i = 0, n = randi(...HEAVEN.rifts); i < n; i++) {
    const spot = openSpot(3); if (!spot) break;
    const len = rand(5, 11), wid = rand(0.7, 1.6), geo = riftShape(len, wid);
    const holder = new THREE.Group();
    holder.position.set(spot[0], rand(-5, -1.2), spot[1]); holder.rotation.y = rand(0, 6.28);
    const halo = new THREE.Mesh(geo, riftHalo); halo.scale.set(1.25, 1, 3.2); halo.position.y = -0.03; halo.renderOrder = 1;
    const glow = new THREE.Mesh(geo, riftGlow); glow.scale.set(1.08, 1, 1.7); glow.position.y = -0.015; glow.renderOrder = 1;
    const core = new THREE.Mesh(geo, voidMat); core.renderOrder = 2;
    holder.add(halo, glow, core);
    // shards of black glass tumbling around the tear
    const shards = [];
    for (let k = 0, nk = randi(4, 8); k < nk; k++) {
      const s = new THREE.Mesh(GEO.cone, shardMat); s.scale.set(rand(0.08, 0.2), rand(0.3, 0.7), rand(0.08, 0.2));
      s.position.set(rand(-len / 2, len / 2), rand(0.3, 2.2), rand(-1.5, 1.5)); s.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
      holder.add(s); shards.push({ s, y: s.position.y, ph: rand(0, 6.28), sp: rand(0.3, 0.9) });
    }
    group.add(holder); holder.userData.sky = 'rift';
    rifts.push({ holder, shards, ph: rand(0, 6.28) });
  }
  anims.push((t) => {
    for (const r of rifts) {
      const k = 1 + 0.06 * Math.sin(t * 1.3 + r.ph);
      r.holder.scale.set(1, 1, r.holder.userData.open * k);
      for (const q of r.shards) { q.s.rotation.x += 0.01 * q.sp; q.s.rotation.y += 0.013 * q.sp; q.s.position.y = q.y + Math.sin(t * q.sp + q.ph) * 0.25; }
    }
  });

  // --- rifts cracking the floor of some halls (decor only: the floor stays walkable)
  const floorCrack = basicC(0x08000e), floorGlow = new THREE.MeshBasicMaterial({ color: 0x9a3aff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const floorRifts = [];
  for (const r of map.rooms) {
    if (r.start || r.stairs || r.boss || Math.random() > HEAVEN.floorRifts) continue;
    const list = floors[r.id]; if (!list?.length) continue;
    const [x, y] = list[randi(0, list.length - 1)];
    const geo = riftShape(rand(1.6, 3.2), rand(0.18, 0.34));
    const holder = new THREE.Group(); holder.position.set(x, 0.013, y); holder.rotation.y = rand(0, 6.28);
    const glow = new THREE.Mesh(geo, floorGlow); glow.scale.set(1.2, 1, 2.6); glow.renderOrder = 1;
    const core = new THREE.Mesh(geo, floorCrack); core.position.y = 0.004;
    holder.add(glow, core); group.add(holder);
    floorRifts.push({ holder, room: r });
  }

  // --- floating debris: rocks drifting in the sky, some carrying a broken column
  const rockMat = texMat('heaven', 'wall', { color: 0xe8e0d0, flat: 0xd8d0c0, scale: 0.5, shared: false, variant: BIOMES.heaven.tex.wall }); rockMat.fog = false;
  const colMat = texMat('heaven', 'pillar', { color: 0xfaf6ee, uv: 'mesh', repeat: [2, 2], shared: false }); colMat.fog = false;
  const debris = [];
  const rg = rockGeo();
  for (let i = 0, n = randi(...HEAVEN.debris); i < n; i++) {
    const spot = openSpot(2); if (!spot) break;
    const d = new THREE.Group(); const s = rand(0.6, 1.8);
    const rk = new THREE.Mesh(rg, rockMat); rk.scale.set(s, s * rand(1.2, 2.2), s * rand(0.7, 1.1)); d.add(rk);
    const top = new THREE.Mesh(GEO.cyl, rockMat); top.scale.set(s, 0.12, s * 0.9); top.position.y = -0.06; d.add(top);
    if (s > 1 && Math.random() < 0.6) {
      const h = rand(0.5, 1.6);
      const col = new THREE.Mesh(GEO.cyl, colMat); col.scale.set(0.26, h, 0.26); col.position.set(rand(-0.3, 0.3), h / 2, rand(-0.3, 0.3));
      col.rotation.z = rand(-0.25, 0.25); d.add(col);
    }
    d.position.set(spot[0], rand(-4.5, -0.8), spot[1]); d.rotation.y = rand(0, 6.28);
    group.add(d); d.userData.sky = 'rock'; debris.push({ d, y: d.position.y, ph: rand(0, 6.28), sp: rand(0.2, 0.45) });
  }
  anims.push((t) => { for (const q of debris) { q.d.position.y = q.y + Math.sin(t * q.sp + q.ph) * 0.35 - (q.d.userData.sink || 0); q.d.rotation.y += 0.0007; } });

  // --- one hook: time, cleansing, darkness
  let last = performance.now() / 1000;
  const holder = new THREE.Object3D();
  holder.userData.anim = (t) => {
    const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
    uTime.value = t % 1000;
    const clean = G._corrK ?? 0, dark = G._bossDark || 0, dim = G.skyDim || 0;
    const lite = (1 - 0.9 * dark) * (1 - 0.8 * dim);
    // bridges and rails: violet light while corrupted, gold once cleansed
    parts.bridgeMat.color.copy(cA.set(HEAVEN.bridge.corrupt).lerp(cB.set(HEAVEN.bridge.clean), clean)).multiplyScalar(lite);
    parts.railMat.color.copy(cA.set(0xd080ff).lerp(cB.set(0xfff4d0), clean)).multiplyScalar(lite);
    // the machinery tarnishes while heaven is corrupted, and its studs burn red like eyes
    gold.color.copy(cA.set(0x8a5a9a).lerp(cB.set(0xf0c850), clean)).multiplyScalar(lite);
    gold.emissive.copy(cA.set(0x2a0a3a).lerp(cB.set(0x806020), clean)).multiplyScalar(lite);
    goldDim.color.copy(cA.set(0x6a4878).lerp(cB.set(0xc89a40), clean)).multiplyScalar(lite);
    beadMat.color.copy(cA.set(0xff3050).lerp(cB.set(0xfff4d0), clean)).multiplyScalar(lite);
    cloudMat.color.copy(cA.set(0x5a3a78).lerp(cB.set(0xfff6ea), clean)).multiplyScalar(lite);
    rockMat.color.copy(cA.set(0x6a4a7a).lerp(cB.set(0xe8e0d0), clean)).multiplyScalar(lite);
    colMat.color.copy(cA.set(0x8a6a9a).lerp(cB.set(0xfaf6ee), clean)).multiplyScalar(lite);
    shardMat.emissiveIntensity = 0.6 * (1 - clean * 0.7);
    // the rifts narrow as heaven is cleansed, but never quite close; the Archon's darkness tears them open
    const open = Math.max(0.25, 1 - clean * 0.75) * (1 + dark * 0.6) * Math.max(0.02, 1 - (G._radiant || 0) * (1 - dark) * 1.7); // the radiance closes them
    for (const r of rifts) r.holder.userData.open = open;
    const pulse = 0.75 + 0.25 * Math.sin(t * 1.7);
    riftGlow.opacity = 0.7 * pulse * Math.max(0.3, 1 - clean * 0.7);
    riftHalo.opacity = 0.35 * pulse * Math.max(0.3, 1 - clean * 0.7) * (1 + dark);
    // floor rifts seal in a hall once it is cleansed
    for (const f of floorRifts) { const k = 1 - (f.room._k ?? 0); f.holder.visible = k > 0.02; f.holder.scale.set(1, 1, Math.max(0.05, k)); }
    floorGlow.opacity = 0.55 * pulse;
    for (const a of anims) a(t, dt);
  };
  for (const r of rifts) r.holder.userData.open = 1;
  decor.push(holder);
  return { cloudMat };
}
