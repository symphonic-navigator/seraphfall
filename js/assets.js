// Generated 3D props (Tripo via Higgsfield, packed by tools/models/pack.sh).
// Models ship as base64 JSON because the claude.ai artifact sandbox serves no .glb and blocks
// fetch() of blob:/data: URLs; GLTFLoader therefore has to use <img> textures (see parseGlb).
// Everything degrades gracefully: until (or unless) a model is loaded, callers fall back to the
// procedural primitives they always had.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toon } from './gfx.js';

export const MODEL_NAMES = [
  'chest_cellar', 'chest_hell', 'chest_heaven',
  'torch_cellar', 'brazier_hell', 'brazier_heaven',
  'sword', 'bow', 'armor', 'ring', 'amulet', 'gem', 'key', 'potion_hp', 'potion_mana',
];
const templates = new Map();
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x120a10, side: THREE.BackSide });
export const ASSETS = { ready: false, promise: null };

export function parseGlb(loader, bin) {
  return new Promise((res, rej) => {
    // GLTFParser picks ImageBitmapLoader when createImageBitmap exists; that path fetch()es a
    // blob: URL, which the sandbox refuses. Hide it for the synchronous part of parse().
    const cib = window.createImageBitmap;
    window.createImageBitmap = undefined;
    try { loader.parse(bin, '', res, rej); } finally { window.createImageBitmap = cib; }
  });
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

// Normalise a loaded scene: toon materials, outlines, centred on x/z, standing on y=0,
// largest dimension 1. Also records the centre of its top slice (where flames go).
function prep(name, scene) {
  const root = new THREE.Group();
  root.add(scene);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z);
  scene.scale.multiplyScalar(k);
  scene.position.multiplyScalar(k);
  scene.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2 * k, box.min.y * k, (box.min.z + box.max.z) / 2 * k));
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
    o.material = src.map ? toon(0xffffff, { map: src.map }) : toon(src.name === 'chest_inner' ? 0x2a170c : (src.color?.getHex() ?? 0xffffff));
    o.castShadow = true;
    // ~1.2% of the model's size, expressed in this mesh's local units
    const s = new THREE.Vector3(); o.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    const hull = new THREE.Mesh(hullGeometry(o.geometry, 0.012 / s.x), outlineMat);
    hull.castShadow = false; hull.userData.hull = true;
    o.add(hull);
  }
  templates.set(name, { root, top, size: hb.getSize(new THREE.Vector3()) });
}

export function loadAssets(base = 'assets/models/') {
  if (ASSETS.promise) return ASSETS.promise;
  const loader = new GLTFLoader();
  ASSETS.promise = Promise.all(MODEL_NAMES.map((n) => fetch(`${base}${n}.json`)
    .then((r) => r.json())
    .then((j) => parseGlb(loader, Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)).buffer))
    .then((g) => prep(n, g.scene))
    .catch((e) => console.warn(`model ${n} not loaded:`, e))))
    .then(() => { ASSETS.ready = true; });
  return ASSETS.promise;
}

export const hasModel = (name) => templates.has(name);

// A clone (shared geometry/materials) scaled so its largest dimension is `size`.
// Returns null when the model is not available. userData.top = flame anchor, userData.dims = size.
export function getModel(name, size = 1) {
  const t = templates.get(name);
  if (!t) return null;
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
