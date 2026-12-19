// Biome floor/wall textures (Higgsfield-generated, see assets/textures/README.md).
// Textures are mapped in world space, so neighbouring tiles continue the pattern seamlessly.
import * as THREE from 'three';
import { G } from './state.js';
import { toon, toonC } from './gfx.js';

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

function load(url, srgb, repeat) {
  const key = repeat ? `${url}|${repeat}` : url;
  if (cache.has(key)) return cache.get(key);
  if (repeat) { // a repeated copy shares the image with the base texture
    const base = load(url, srgb), t = new THREE.Texture();
    t.source = base.source; // shared image: uploads once the base finishes loading
    t.userData.url = url;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = base.colorSpace; t.anisotropy = base.anisotropy;
    t.repeat.set(repeat[0], repeat[1]);
    if (base.image) t.needsUpdate = true; else (base.userData.deps ??= []).push(t);
    cache.set(key, t);
    return t;
  }
  const t = loader.load(url, () => { for (const d of t.userData.deps ?? []) d.needsUpdate = true; }, undefined, () => fallback(url));
  t.userData.url = url;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = G.renderer ? Math.min(8, G.renderer.capabilities.getMaxAnisotropy()) : 4;
  cache.set(key, t);
  return t;
}

/** Texture pair for a surface, e.g. ('cellar', 'floor', 'a'). `repeat` [u, v] is for mesh-UV use. */
export function surfaceTextures(set, kind, variant = 'a', repeat = null, glow = false) {
  const v = (kind === 'floor' || kind === 'wall') && (urlTex === 'a' || urlTex === 'b') ? urlTex : variant;
  const p = `${BASE}/${set}/${kind}_${v}`;
  const t = { map: load(`${p}.jpg`, true, repeat), normalMap: load(`${p}_n.jpg`, false, repeat) };
  if (glow) t.emissiveMap = load(`${p}_e.jpg`, true, repeat); // lava mask (tools/textures/glow_mask.py)
  return t;
}

// ---------------------------------------------------------------- burning glow (hell depths)
// Lava seams pulse in slow waves that roll across the floor, with a faster flicker on top.
// Brightness range and colour live here; which depths glow is `tex.glow` in js/data.js.
export const GLOW = { color: 0xff5a18, min: 0.35, max: 1.35, speed: 1.0 };
const glowTime = { value: 0 };
/** Advance the glow animation; call once per frame with the game time in seconds. */
export function tickTextures(t) { glowTime.value = t * GLOW.speed; }

/**
 * Put a surface texture on a material and switch it to world-space UVs:
 * top faces use XZ, side faces use the horizontal axis + height.
 * `flatColor` is restored if the texture fails to load.
 */
export function applySurface(mat, tex, flatColor, uvScale = UV_SCALE) {
  mat.map = tex.map;
  mat.normalMap = tex.normalMap;
  const glow = !!tex.emissiveMap;
  if (glow) { mat.emissiveMap = tex.emissiveMap; mat.emissive.set(GLOW.color); mat.emissiveIntensity = 1; }
  mat.normalScale.set(0.9, 0.9);
  mat.userData.flatColor = flatColor;
  mat.onBeforeCompile = (sh) => {
    THREE.Material.prototype.onBeforeCompile(sh); // visibility uniforms (lighting.js)
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        vec3 an = abs(normal);
        vec2 wuv = an.y > 0.5 ? wp.xz : (an.x > 0.5 ? vec2(wp.z, wp.y) : vec2(wp.x, wp.y));
        wuv *= ${uvScale.toFixed(3)};
        #ifdef USE_MAP
          vMapUv = wuv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = wuv;
        #endif
        ${glow ? 'vEmissiveMapUv = wuv; vGlowWp = wp.xyz;' : ''}
      }`);
    if (!glow) return;
    sh.uniforms.uGlowT = glowTime;
    sh.vertexShader = 'varying vec3 vGlowWp;\n' + sh.vertexShader;
    sh.fragmentShader = 'varying vec3 vGlowWp;\nuniform float uGlowT;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 p = vGlowWp;
        float wave = 0.5 + 0.5 * sin(uGlowT * 1.1 + p.x * 0.55 + p.z * 0.35);          // slow swell rolling across the room
        float ripple = 0.5 + 0.5 * sin(uGlowT * 2.7 - p.x * 1.9 + p.z * 1.3 + p.y * 2.0); // finer, faster ripple
        float flick = 0.85 + 0.15 * sin(uGlowT * 11.0 + p.x * 7.3 + p.z * 5.1);           // ember flicker
        float k = mix(${GLOW.min.toFixed(2)}, ${GLOW.max.toFixed(2)}, wave * 0.65 + ripple * 0.35) * flick;
        totalEmissiveRadiance *= k;
      }`);
  };
  mat.customProgramCacheKey = () => `worldUV${uvScale}${glow ? 'glow' : ''}`;
  mat.needsUpdate = true;
  mats.add(mat);
  return mat;
}

export function forgetSurface(mat) { mats.delete(mat); }

/** Put a texture on the mesh's own UVs (cylinders, crate faces), repeated `repeat` times. */
function applyMeshUV(mat, tex, flatColor) {
  mat.map = tex.map;
  mat.normalMap = tex.normalMap;
  mat.normalScale.set(0.9, 0.9);
  mat.userData.flatColor = flatColor;
  mat.needsUpdate = true;
  mats.add(mat);
  return mat;
}

const propCache = new Map();
/**
 * Shared textured toon material for props and decor, e.g. texMat('props', 'crate', { uv: 'mesh' }).
 * - color: multiplied with the texture (keep near white unless the surface is tinted on purpose)
 * - flat:  colour used when textures are off or fail to load
 * - uv:    'world' (default, scale = repeats per world unit) or 'mesh' (repeat = [u, v] on the mesh UVs)
 * Cached and never disposed, like toonC.
 */
export function texMat(set, kind, { color = 0xffffff, flat = color, uv = 'world', scale = 0.5, repeat = [1, 1], emissive = 0, ei = 0, shared = true, variant = 'a' } = {}) {
  if (!texturesEnabled) return toonC(flat, emissive, ei);
  const key = [set, kind, variant, color, flat, uv, scale, repeat, emissive, ei].join('|');
  if (shared && propCache.has(key)) return propCache.get(key);
  const m = toon(color, emissive ? { emissive, emissiveIntensity: ei } : {});
  if (uv === 'mesh') applyMeshUV(m, surfaceTextures(set, kind, variant, repeat), flat);
  else applySurface(m, surfaceTextures(set, kind, variant), flat, scale);
  if (shared) propCache.set(key, m);
  return m;
}
