// Seraphfall — low-poly stand-ins for the rigged models (ADR 0083).
// Every Tripo monster is ~20k triangles and every hero ~30k. That detail shows in the main pass, but
// the shadow maps (up to 19 renders a frame), the outline hull and the glide afterimages don't need it.
// At load each skinned mesh gets a second, simplified index list (meshoptimizer, vendored; ~15 ms a
// mesh) over the SAME vertices, so skin weights, bones and GPU buffers are shared:
//   - the shadow passes draw the lo part of the index buffer (drawRange swapped around each shadow draw),
//   - the outline hull is built on the lo list,
//   - glide afterimages draw the lo list.
// ?lod=off keeps the full meshes everywhere, for comparison.
import * as THREE from 'three';
import { MeshoptSimplifier } from './vendor/meshopt_simplifier.js';

export const LOD = {
  ratio: 0.2,      // share of the triangles the stand-in keeps
  error: 0.02,     // max deviation, relative to the mesh size
};
const OFF = new URLSearchParams(location.search).get('lod') === 'off';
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

/**
 * Append the lo list to the geometry's own index buffer: the main pass draws [0, hi), the shadow
 * passes [hi, hi + lo) (see the SkinnedMesh hooks below). Returns true when the geometry has a lo part.
 */
export function addShadowLod(geo) {
  if (geo.userData.lo) return true;
  const lo = lodIndex(geo); if (!lo) return false;
  const hi = geo.index.array, n = hi.length;
  const Arr = hi.constructor;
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
