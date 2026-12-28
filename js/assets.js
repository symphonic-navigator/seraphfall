// Generated 3D props (Tripo via Higgsfield, packed by tools/models/pack.sh).
// Models ship as base64 JSON because the claude.ai artifact sandbox serves no .glb and blocks
// fetch() of blob:/data: URLs; GLTFLoader therefore has to use <img> textures (see parseGlb).
// Everything degrades gracefully: until (or unless) a model is loaded, callers fall back to the
// procedural primitives they always had.
import { TOUCH } from './view.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toon } from './gfx.js';
import { modelBytes, dropBytes } from './modelfile.js';

export const GEAR_NAMES = ['sword', 'axe', 'bow', 'crossbow', 'quiver', 'wand', 'tome', 'shield_warrior', 'shield_valkyrie'].map((n) => `gear_${n}`);
export const MODEL_NAMES = [
  'chest_cellar', 'chest_hell', 'chest_heaven',
  'torch_cellar', 'brazier_hell', 'brazier_heaven',
  'town_hut', 'town_ship',
  // dungeon dressing (dressing.js, ADR 0057)
  'prop_amphora', 'prop_urn', 'prop_candelabra', 'prop_sacks', 'prop_statue',
  'prop_penitent', // Judgement's kneeling statues (judgement.js, ADR 0141)
  // omen fountains and healing springs per biome (shrines.js, ADR 0085)
  ...['forest', 'cellar', 'hell', 'heaven'].flatMap((b) => [`shrine_${b}_boost`, `shrine_${b}_heal`]),
  // the marble columns of heaven (dungeon.js makePillar, ADR 0124)
  'pillar_fluted', 'pillar_mended', 'pillar_twisted', 'pillar_weeping',
  // what still was a plain shape (ADR 0127); what a single Unique boss brings is fetched with it (BOSS_PROPS, uniquefx.js)
  'pillar_cellar', 'pillar_hell', 'prop_gate', 'prop_mushrooms', 'prop_crown', 'prop_trap', 'prop_hand',
  'town_fountain', 'town_altar', 'town_campfire', 'town_tree', 'town_lamp',
  // waypoint pillars per biome (waypoints.js, ADR 0103)
  ...['forest', 'cellar', 'hell', 'heaven'].map((b) => `waypoint_${b}`),
  'armor', 'ring', 'amulet', 'gem', 'key', 'potion_hp', 'potion_mana',
  // the heroes' gear, authored in the gear frame (tools/models/fit_weapon.py + weapons.json): kept as is
  ...GEAR_NAMES,
];
const templates = new Map();
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x120a10, side: THREE.BackSide });

// Phones and tablets (ADR 0136): a browser tab gets far less memory there, and the figures are small on the screen, so
// their pictures go to the graphics card at 512 pixels at most (a quarter of the memory).
const SMALL = 512;
function slim(gltf) {
  const seen = new Map();
  gltf.scene.traverse((o) => {
    for (const m of [o.material].flat()) for (const t of Object.values(m || {})) {
      if (!t?.isTexture || !(t.image?.width > SMALL)) continue;
      const src = t.image; let c = seen.get(src);
      if (!c) {
        c = document.createElement('canvas'); c.width = SMALL; c.height = Math.max(1, Math.round(src.height * SMALL / src.width));
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); seen.set(src, c);
      }
      t.image = c; t.needsUpdate = true;
    }
  });
  return gltf;
}

export function parseGlb(loader, bin) {
  return new Promise((res, rej) => {
    // GLTFParser picks ImageBitmapLoader when createImageBitmap exists; that path fetch()es a
    // blob: URL, which the sandbox refuses. Hide it for the synchronous part of parse().
    const cib = window.createImageBitmap;
    window.createImageBitmap = undefined;
    try { loader.parse(bin, '', TOUCH.on ? (g) => res(slim(g)) : res, rej); } finally { window.createImageBitmap = cib; }
  });
}

// Solid wood inside a chest (faces tools/models/hollow_chest.py marks "chest_wood", UVs in model
// units): a tileable canvas of planks with grain, dark seams and nail heads, tinted per biome.
let plankTex = null;
function chestPlanks() {
  if (plankTex) return plankTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const planks = 5, h = S / planks;
  for (let i = 0; i < planks; i++) {
    const y = i * h, l = 118 + rnd() * 36;
    g.fillStyle = `rgb(${l},${l * 0.68 | 0},${l * 0.42 | 0})`; g.fillRect(0, y, S, h);
    // grain: long wavy streaks along the board
    for (let k = 0; k < 14; k++) {
      const gy = y + 3 + rnd() * (h - 6), a = 0.08 + rnd() * 0.14, ph = rnd() * 6, amp = 0.6 + rnd() * 1.6;
      g.strokeStyle = `rgba(60,30,12,${a})`; g.lineWidth = 0.8 + rnd() * 1.4; g.beginPath();
      for (let x = 0; x <= S; x += 8) g.lineTo(x, gy + Math.sin(x / 37 + ph) * amp);
      g.stroke();
    }
    // a knot now and then
    if (rnd() < 0.6) {
      const kx = rnd() * S, ky = y + h * (0.3 + rnd() * 0.4);
      g.fillStyle = 'rgba(70,36,14,0.55)'; g.beginPath(); g.ellipse(kx, ky, 7, 3.5, 0, 0, 7); g.fill();
    }
    // seam between boards, with a lit edge below it so the plank reads as having depth
    g.fillStyle = 'rgba(30,14,6,0.9)'; g.fillRect(0, y, S, 2.5);
    g.fillStyle = 'rgba(255,220,170,0.18)'; g.fillRect(0, y + 2.5, S, 1.5);
    // butt joint and iron nails
    const bx = (rnd() * S) | 0;
    g.fillStyle = 'rgba(30,14,6,0.8)'; g.fillRect(bx, y, 2, h);
    g.fillStyle = 'rgba(40,40,44,0.95)';
    for (const nx of [bx - 7, bx + 9]) for (const ny of [y + h * 0.3, y + h * 0.7]) { g.beginPath(); g.arc(nx, ny, 2.2, 0, 7); g.fill(); }
  }
  plankTex = new THREE.CanvasTexture(c);
  plankTex.wrapS = plankTex.wrapT = THREE.RepeatWrapping;
  plankTex.repeat.set(2, 2);            // one tile = 0.5 model units, boards ~10 cm wide
  plankTex.colorSpace = THREE.SRGBColorSpace;
  plankTex.anisotropy = 4;
  return plankTex;
}
// per biome: wood tint, metal colour and a faint metal glow
const CHEST_LOOK = {
  chest_cellar: { wood: 0xffffff, metal: 0x4a4a52, glow: 0 },
  chest_hell: { wood: 0x8a5a48, metal: 0x2c2422, glow: 0x5a0e00 },
  chest_heaven: { wood: 0xfff0dc, metal: 0xd8a848, glow: 0x3a2800 },
};
function chestMaterial(model, srcName, mesh) {
  const look = CHEST_LOOK[model] || CHEST_LOOK.chest_cellar;
  if (srcName === 'chest_wood') return cavityShade(toon(look.wood, { map: chestPlanks() }), mesh);
  return toon(look.metal, look.glow ? { emissive: look.glow, emissiveIntensity: 0.5 } : {});
}

// Ambient occlusion for the cavity: point lights can't shade a hole this small (and the hero's own
// light has no shadow), so the wood darkens with depth. Base: darker towards the floor of the box.
// Lid: darker up into the vault. Measured in the chest's rest pose, so the opening lid keeps it.
function cavityShade(mat, mesh) {
  let lid = false; for (let o = mesh; o; o = o.parent) if (o.name === 'lid') lid = true;
  const box = new THREE.Box3().setFromObject(mesh);
  const u = { uToRoot: { value: mesh.matrixWorld.clone() }, uAoY: { value: new THREE.Vector2(box.min.y, box.max.y) } };
  mat.onBeforeCompile = (sh) => {
    THREE.Material.prototype.onBeforeCompile(sh); // visibility uniforms (lighting.js)
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uToRoot; uniform vec2 uAoY; varying float vAo;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float h = clamp(((uToRoot * vec4(position, 1.0)).y - uAoY.x) / max(1e-4, uAoY.y - uAoY.x), 0.0, 1.0);
          vAo = ${lid ? 'mix(1.0, 0.35, smoothstep(0.0, 1.0, h))' : 'mix(0.18, 1.0, smoothstep(0.05, 1.0, h))'}; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAo;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= vAo;');
  };
  mat.customProgramCacheKey = () => `chestAo${lid ? 'L' : 'B'}`;
  return mat;
}

// Inverted-hull outline from the mesh pushed out along its normals (works for any pivot).
function hullGeometry(geo, push) {
  const g = new THREE.BufferGeometry();
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i) + nrm.getX(i) * push;
    out[i * 3 + 1] = pos.getY(i) + nrm.getY(i) * push;
    out[i * 3 + 2] = pos.getZ(i) + nrm.getZ(i) * push;
  }
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  if (geo.index) g.setIndex(geo.index);
  return g;
}

// Models with something burning or glowing in their painted texture: the pixels `lit` picks (r, g, b 0..255) shine by
// themselves, so lava cracks, lantern glass and mushroom caps stay bright in the dark. `k` = strength.
const hot = (r, g, b) => (r > 150 && r > b * 1.7 && r - b > 70 ? Math.min(1, (r - 130) / 90) : 0);
const GLOWS = {
  prop_crown: { k: 0.4, lit: () => 1 }, boss_cradle: { k: 0.22, lit: () => 1 },
  pillar_hell: { k: 1.1, lit: hot }, prop_lantern: { k: 0.9, lit: hot }, town_lamp: { k: 0.9, lit: hot }, town_campfire: { k: 0.9, lit: hot },
  prop_gate: { k: 0.7, lit: hot },
  boss_angel_lantern: { k: 0.8, lit: (r, g, b) => (Math.min(r, g, b) > 165 ? Math.min(1, (Math.min(r, g, b) - 150) / 60) : 0) },
  boss_pod: { k: 1.2, lit: (r, g, b) => (g > 150 && g > b * 1.6 && g > r * 1.1 ? Math.min(1, (g - 130) / 80) : 0) },
  prop_mushrooms: { k: 0.45, lit: (r, g, b) => (g > 105 && b > r * 1.25 && g > r * 1.35 ? Math.min(1, (g - 80) / 90) : 0) },
};
function glowMap(map, lit) {
  const im = map.image, c = document.createElement('canvas'); c.width = Math.min(512, im.width); c.height = Math.min(512, im.height);
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const w = lit(p[i], p[i + 1], p[i + 2]); p[i] *= w; p[i + 1] *= w; p[i + 2] *= w; }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = map.flipY; t.wrapS = map.wrapS; t.wrapT = map.wrapT;
  return t;
}
const glowing = (name, map) => (GLOWS[name] && map.image ? { emissive: 0xffffff, emissiveMap: glowMap(map, GLOWS[name].lit), emissiveIntensity: GLOWS[name].k } : {});

// Normalise a loaded scene: toon materials, outlines, centred on x/z, standing on y=0,
// largest dimension 1. Also records the centre of its top slice (where flames go).
// Gear models (gear_*) keep their authored frame and size: the grip sits on the origin.
function prep(name, scene) {
  const root = new THREE.Group();
  root.add(scene);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  if (!name.startsWith('gear_')) {
    const k = 1 / Math.max(size.x, size.y, size.z);
    scene.scale.multiplyScalar(k);
    scene.position.multiplyScalar(k);
    scene.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2 * k, box.min.y * k, (box.min.z + box.max.z) / 2 * k));
  }
  root.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // top slice centre in root space
  const v = new THREE.Vector3(), top = new THREE.Vector3(); let n = 0;
  const hb = new THREE.Box3().setFromObject(scene);
  for (const o of meshes) {
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      if (v.y > hb.max.y - 0.06) { top.add(v); n++; }
    }
  }
  if (n) top.divideScalar(n);
  for (const o of meshes) {
    const src = o.material;
    if (src.name === 'chest_wood' || src.name === 'chest_metal') o.material = chestMaterial(name, src.name, o);
    else o.material = src.map ? toon(0xffffff, name === 'unique_debtor' ? { map: src.map, emissive: 0xffffff, emissiveMap: src.map, emissiveIntensity: 0.3 } : { map: src.map, ...glowing(name, src.map) }) : toon(src.name === 'chest_inner' ? 0x2a170c : (src.color?.getHex() ?? 0xffffff));
    o.castShadow = true;
    if (name.startsWith('chest_')) o.receiveShadow = true; // the lid shades the cavity
    // ~1.2% of the model's size (less where rags and chains would drown in it), expressed in this mesh's local units
    const s = new THREE.Vector3(); o.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    const hull = new THREE.Mesh(hullGeometry(o.geometry, (name.startsWith('gear_') ? 0.007 : FINE.has(name) ? 0.006 : name.startsWith('waypoint_') || name.startsWith('pillar_') ? 0.005 : name === 'unique_debtor' ? 0.005 : 0.012) / s.x), outlineMat);
    hull.castShadow = false; hull.userData.hull = true;
    o.add(hull);
  }
  templates.set(name, { root, top, size: hb.getSize(new THREE.Vector3()) });
}

// thin bars, teeth and twigs would drown in the full outline
const FINE = new Set(['prop_gate', 'prop_trap', 'prop_lantern', 'town_lamp', 'boss_angel_lantern', 'boss_candles', 'boss_grave', 'prop_hand', 'town_altar', 'town_fountain', 'boss_quench', 'boss_cradle']);
// One model, fetched once. packs.js asks for MODEL_NAMES before the place that shows them; what only one boss needs
// (unique_debtor) is asked for when that boss is about to appear.
const fetched = new Map();
export function loadModel(n, base = 'assets/models/') {
  if (!fetched.has(n)) fetched.set(n, modelBytes(n, base)
    .then((bin) => parseGlb(new GLTFLoader(), bin))
    .then((g) => { prep(n, g.scene); dropBytes(n); })
    .catch((e) => { fetched.delete(n); console.warn(`model ${n} not loaded:`, e); }));
  return fetched.get(n);
}
export const loadGear = () => Promise.all(GEAR_NAMES.map((n) => loadModel(n)));
export const loadAssets = () => Promise.all(MODEL_NAMES.map((n) => loadModel(n))); // every prop; packs.js asks for less

const LISTED = new Set(MODEL_NAMES);
export const MISSED = new Set(); // asked for before it was loaded (tools/regress/loading.mjs)
export const hasModel = (name) => templates.has(name);

// A clone (shared geometry/materials) scaled so its largest dimension is `size` (gear: scaled by `size`).
// Returns null when the model is not available. userData.top = flame anchor, userData.dims = size.
export function getModel(name, size = 1) {
  const t = templates.get(name);
  if (!t) { if (LISTED.has(name)) { MISSED.add(name); loadModel(name); } return null; } // packs.js left it out: there the next time
  const g = t.root.clone(true);
  g.scale.setScalar(size);
  g.userData.top = t.top.clone().multiplyScalar(size);
  g.userData.dims = t.size.clone().multiplyScalar(size);
  return g;
}

// Same, but every material swapped for a tinted copy (cached per colour), e.g. gem tiers.
const tintCache = new Map();
export function getTinted(name, size, hex, glow = 0.35) {
  const g = getModel(name, size);
  if (!g) return null;
  g.traverse((o) => {
    if (!o.isMesh || o.userData.hull) return;
    const key = `${name}|${hex}|${o.material.uuid}`;
    if (!tintCache.has(key)) {
      const m = o.material.clone();
      m.color = new THREE.Color(hex); m.emissive = new THREE.Color(hex); m.emissiveIntensity = glow;
      tintCache.set(key, m);
    }
    o.material = tintCache.get(key);
  });
  return g;
}
