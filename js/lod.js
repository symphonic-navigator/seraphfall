// Seraphfall — low-poly stand-ins for the rigged models (ADR 0083).
// Every Tripo monster is ~20k triangles and every hero ~30k. That detail shows in the main pass, but
// the shadow maps (up to 19 renders a frame), the outline hull and the glide afterimages don't need it.
// At load each skinned mesh gets a second, simplified index list (meshoptimizer, vendored; ~15 ms a
// mesh) over the SAME vertices, so skin weights, bones and GPU buffers are shared:
//   - the shadow passes draw the lo part of the index buffer (drawRange swapped around each shadow draw),
//   - the outline hull is built on the lo list,
//   - glide afterimages draw the lo list.
// Monsters go one step further (ADR 0113): what the main pass draws of them is a second, finer list with 30 % of the
// triangles. That one also weighs texture coordinates and normals, so patterns and folds stay where they are; at the
// size a monster has on screen it can't be told from the full mesh. Heroes keep all their triangles.
// ?lod=off keeps the full meshes everywhere, ?lod=shadow only thins out shadows and hulls, for comparison.
import * as THREE from 'three';
import { MeshoptSimplifier } from './vendor/meshopt_simplifier.js';

export const LOD = {
  ratio: 0.2,      // share of the triangles the stand-in keeps
  error: 0.02,     // max deviation, relative to the mesh size
  foe: { ratio: 0.3, error: 0.05, uv: 1, normal: 0.2 }, // monsters in the main pass; uv, normal: weight of a deviation there
};
const ASK = new URLSearchParams(location.search).get('lod'), OFF = ASK === 'off';
let ok = false;
export const lodReady = OFF ? Promise.resolve() : MeshoptSimplifier.ready.then(() => { ok = true; }).catch((e) => console.warn('lod: simplifier unavailable', e));

/** Simplified triangle list for an indexed geometry (Uint32Array), or null. Cached on the geometry. */
export function lodIndex(geo) {
  if (OFF || !ok || !geo.index) return null;
  if (geo.userData.loIdx !== undefined) return geo.userData.loIdx;
  const pos = geo.attributes.position;
  let arr, stride;
  if (pos.isInterleavedBufferAttribute) { arr = pos.data.array; stride = pos.data.stride; if (pos.offset) arr = arr.subarray(pos.offset); }
  else { arr = pos.array; stride = pos.itemSize; }
  let lo = null;
  try {
    const idx = geo.userData.hiIdx ?? Uint32Array.from(geo.index.array);
    const target = Math.max(3, Math.floor(idx.length * LOD.ratio / 3) * 3);
    [lo] = MeshoptSimplifier.simplify(idx, arr instanceof Float32Array ? arr : Float32Array.from(arr), stride, target, LOD.error, ['Permissive']);
    if (lo.length >= idx.length * 0.9) lo = null; // nothing gained
  } catch (e) { console.warn('lod: simplify failed', e); lo = null; }
  geo.userData.loIdx = lo;
  return lo;
}

/** The finer list monsters are drawn with: a Uint32Array, or null when it can't be made. */
function foeIndex(geo, idx) {
  if (ASK === 'shadow') return null;
  const { position: p, uv, normal: n } = geo.attributes;
  if (!uv || !n) return null;
  const pos = new Float32Array(p.count * 3), at = new Float32Array(p.count * 5), L = LOD.foe;
  for (let i = 0; i < p.count; i++) {
    pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i);
    at[i * 5] = uv.getX(i); at[i * 5 + 1] = uv.getY(i); at[i * 5 + 2] = n.getX(i); at[i * 5 + 3] = n.getY(i); at[i * 5 + 4] = n.getZ(i);
  }
  try {
    const [out] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(idx), pos, 3, at, 5, [L.uv, L.uv, L.normal, L.normal, L.normal], null, Math.floor(idx.length * L.ratio / 3) * 3, L.error, ['Permissive']);
    return out.length && out.length < idx.length * 0.9 ? out : null;
  } catch (e) { console.warn('lod: simplify failed', e); return null; }
}

/**
 * Append the lo list to the geometry's own index buffer: the main pass draws [0, hi), the shadow
 * passes [hi, hi + lo) (see the SkinnedMesh hooks below). For a monster (foe) hi is the finer list from above. Returns true when the geometry has a lo part.
 */
export function addShadowLod(geo, foe = false) {
  if (geo.userData.lo) return true;
  const lo = lodIndex(geo); if (!lo) return false;
  const Arr = geo.index.array.constructor;
  const hi = (foe && foeIndex(geo, geo.index.array)) || geo.index.array, n = hi.length;
  const all = new Arr(n + lo.length); all.set(hi); all.set(lo, n);
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  geo.userData.lo = { hi: n, start: n, count: lo.length };
  geo.setDrawRange(0, n);
  return true;
}

/** A geometry that shares every buffer of `geo` but draws only its lo list (afterimages). */
export function loView(geo) {
  const lo = geo.userData.lo; if (!lo) return geo;
  if (geo.userData.loView) return geo.userData.loView;
  const v = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) v.setAttribute(k, a);
  v.setIndex(geo.index);
  v.setDrawRange(lo.start, lo.count);
  v.boundingSphere = geo.boundingSphere; v.boundingBox = geo.boundingBox;
  geo.userData.loView = v;
  return v;
}

// every skinned mesh (and its clones, which share the geometry) casts its shadow from the lo list
THREE.SkinnedMesh.prototype.onBeforeShadow = function (r, o, cam, shCam, geometry) {
  const lo = geometry.userData.lo; if (lo) geometry.setDrawRange(lo.start, lo.count);
};
THREE.SkinnedMesh.prototype.onAfterShadow = function (r, o, cam, shCam, geometry) {
  const lo = geometry.userData.lo; if (lo) geometry.setDrawRange(0, lo.hi);
};
