// Biome floor/wall textures (Higgsfield-generated, see assets/textures/README.md).
// Textures are mapped in world space, so neighbouring tiles continue the pattern seamlessly.
import * as THREE from 'three';
import { G } from './state.js';

const BASE = 'assets/textures';
const UV_SCALE = 0.25; // one texture repeat covers 4x4 world units (one floor slab ≈ one tile)
const loader = new THREE.TextureLoader();
const cache = new Map();
const mats = new Set(); // materials using textures, so a failed load can fall back to flat colours

// URL override for quick comparisons:  ?tex=off | ?tex=a | ?tex=b
const urlTex = new URLSearchParams(location.search).get('tex');
export const texturesEnabled = urlTex !== 'off';

function fallback(url) {
  console.warn(`[textures] failed to load ${url}, using flat colours`);
  for (const m of mats) {
    if (m.map?.userData.url !== url && m.normalMap?.userData.url !== url) continue;
    m.map = null; m.normalMap = null;
    if (m.userData.flatColor !== undefined) m.color.set(m.userData.flatColor);
    m.needsUpdate = true;
  }
}

function load(url, srgb) {
  if (cache.has(url)) return cache.get(url);
  const t = loader.load(url, undefined, undefined, () => fallback(url));
  t.userData.url = url;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = G.renderer ? Math.min(8, G.renderer.capabilities.getMaxAnisotropy()) : 4;
  cache.set(url, t);
  return t;
}

/** Texture pair for a biome surface, e.g. ('cellar', 'floor', 'a'). */
export function surfaceTextures(biomeId, kind, variant) {
  const v = urlTex === 'a' || urlTex === 'b' ? urlTex : variant;
  const p = `${BASE}/${biomeId}/${kind}_${v}`;
  return { map: load(`${p}.jpg`, true), normalMap: load(`${p}_n.jpg`, false) };
}

/**
 * Put a surface texture on a material and switch it to world-space UVs:
 * top faces use XZ, side faces use the horizontal axis + height.
 * `flatColor` is restored if the texture fails to load.
 */
export function applySurface(mat, tex, flatColor) {
  mat.map = tex.map;
  mat.normalMap = tex.normalMap;
  mat.normalScale.set(0.9, 0.9);
  mat.userData.flatColor = flatColor;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vec3 an = abs(normal);
        vec2 wuv = an.y > 0.5 ? wp.xz : (an.x > 0.5 ? vec2(wp.z, wp.y) : vec2(wp.x, wp.y));
        wuv *= ${UV_SCALE.toFixed(3)};
        #ifdef USE_MAP
          vMapUv = wuv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = wuv;
        #endif
      }`);
  };
  mat.customProgramCacheKey = () => 'worldUV';
  mat.needsUpdate = true;
  mats.add(mat);
  return mat;
}

export function forgetSurface(mat) { mats.delete(mat); }
