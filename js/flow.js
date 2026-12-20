// Seraphfall — flowing liquids: shared shader pieces for hell's lava and heaven's waterfalls.
// See docs/adr/0043-flowing-lava-and-waterfalls.md.
//
// Everything here is procedural (no textures): a cheap 3-octave value-noise fbm, advected along a
// flow direction with the classic two-phase flow-map trick so the surface streams forever without
// smearing. Lava pools sample their flow direction from a per-level data texture (lava.js); falls
// and waterfalls flow along their ribbon's length (uv.y).
//
// Materials are built on MeshBasicMaterial so they keep the global fog and line-of-sight patch
// (lighting.js): the liquid colour is written just before tone mapping, fog and visibility run after.
import * as THREE from 'three';

export const flowTime = { value: 0 };
/** Advance all liquids; call once per frame (any monotonic seconds). */
export function tickFlow(t) { flowTime.value = t % 1000; }

export const FLOW_GLSL = /* glsl */ `
float flHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float flNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(flHash(i), flHash(i + vec2(1.0, 0.0)), u.x), mix(flHash(i + vec2(0.0, 1.0)), flHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float flFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * flNoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s / 0.875;
}
// two-phase flow map: two copies of the noise slide along dir, each fading out before it resets
float flFlow(vec2 p, vec2 dir, float t) {
  float f1 = fract(t), f2 = fract(t + 0.5);
  float a = flFbm(p - dir * f1), b = flFbm(p - dir * f2 + vec2(3.1, 7.7));
  return mix(a, b, abs(1.0 - 2.0 * f1));
}
// molten rock by heat h (0..1+): dark red -> red -> orange -> yellow-white; crust = cooled black rock
vec3 flLava(float h, float crust) {
  vec3 c = mix(vec3(0.22, 0.008, 0.0), vec3(0.85, 0.09, 0.0), smoothstep(0.2, 0.5, h));
  c = mix(c, vec3(1.0, 0.36, 0.03), smoothstep(0.55, 0.8, h));
  c = mix(c, vec3(1.0, 0.8, 0.4), smoothstep(0.9, 1.08, h));
  return mix(c, vec3(0.022, 0.007, 0.005), crust);
}
`;

/**
 * Builds a ribbon along a path (array of [x, y, z]), `width` wide, spread along `side` (unit Vector3).
 * uv.x runs across (0..1), uv.y is the arc length in world units from the start (0 at the start).
 * Returns the geometry and the total length.
 */
export function ribbonGeo(path, width, side, segsAcross = 1) {
  const pts = path.map((p) => new THREE.Vector3(...p));
  let len = 0; const acc = [0];
  for (let i = 1; i < pts.length; i++) { len += pts[i].distanceTo(pts[i - 1]); acc.push(len); }
  const pos = [], uv = [], idx = [];
  const nA = segsAcross + 1;
  pts.forEach((p, i) => {
    for (let k = 0; k < nA; k++) {
      const u = k / segsAcross, o = (u - 0.5) * width;
      pos.push(p.x + side.x * o, p.y + side.y * o, p.z + side.z * o);
      uv.push(u, acc[i]);
    }
  });
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < segsAcross; k++) {
    const a = i * nA + k, b = a + 1, c = a + nA, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, len };
}

/** Samples a smooth path through control points (Catmull-Rom), `n` points. */
export function smoothPath(ctrl, n) {
  const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  return curve.getPoints(n - 1).map((v) => [v.x, v.y, v.z]);
}

/**
 * A MeshBasicMaterial whose colour comes from `body` (GLSL that sets `vec4 col`), with the flow
 * helpers, `uFlowT`, the ribbon uv as `vFlUv` and any extra `uniforms` in scope.
 * `decl` is extra uniform declarations. Keeps fog and the line-of-sight darkness unless fog: false.
 */
export function flowMaterial(key, { body, decl = '', uniforms = {}, ...params }) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, ...params });
  m.onBeforeCompile = (sh) => {
    THREE.Material.prototype.onBeforeCompile(sh); // visibility uniforms (lighting.js)
    sh.uniforms.uFlowT = flowTime;
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFlUv;\nvarying vec3 vFlWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlUv = uv;\nvFlWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFlUv;\nvarying vec3 vFlWp;\nuniform float uFlowT;\n${decl}\n${FLOW_GLSL}`)
      .replace('#include <tonemapping_fragment>', `{ vec4 col = vec4(1.0);\n${body}\n gl_FragColor = col; }\n#include <tonemapping_fragment>`);
  };
  m.customProgramCacheKey = () => 'flow:' + key;
  return m;
}
