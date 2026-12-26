// Seraphfall — FSR 1 upscaling (ADR 0113).
// The level is drawn into a smaller, antialiased picture (the render scale of resscale.js) and brought back to the
// screen's resolution in two passes:
//   EASU  edge-adaptive spatial upsampling: 12 taps, a Lanczos-like kernel turned along the local edge
//   RCAS  robust contrast-adaptive sharpening: 5 taps, backs off where the contrast is already high
// Only the 16:9 stage goes through it. The sky around the stage and the HTML HUD are always at full resolution.
// At 100 % there is nothing to upscale: the picture is copied as it is and both passes are skipped.
//
// ?up=fsr (default) | smooth (plain bilinear, what the browser did before); the debug menu switches it live.
//
// Ported from AMD FidelityFX Super Resolution 1.0 (ffx_fsr1.h) by way of the three.js FSR1Node:
//   Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved. MIT licence
//   Copyright (c) 2010-2026 three.js authors. MIT licence
// The full licence text is in js/vendor/FSR1-LICENSE.txt.
import * as THREE from 'three';
import { resInfo } from './resscale.js';
import { GRADE_GLSL, gradeU } from './grade.js';

export const FSR = {
  samples: 4,        // antialiasing of the small picture; FSR 1 needs an antialiased source
  // RCAS in stops (0 = strongest, 2 = nearly none) at 60 % and at 85 % render scale. Tuned so that the upscaled picture
  // has about the same contrast between neighbouring pixels as a full one; AMD's 0.2 makes our painted textures harsh.
  sharp60: 0.65, sharp85: 1.3,
};
const KEY = 'seraphfall.upscaler', KINDS = ['fsr', 'smooth'];
let kind = 'fsr';

const VERT = /* glsl */`
void main() { gl_Position = vec4(position.xy, 0., 1.); }`;

// every pass works on whole pixels: gl_FragCoord minus the corner of the rectangle it draws into
const EASU = /* glsl */`
uniform sampler2D tIn;
uniform vec2 uIn, uOut;     // input and output size in pixels
vec3 tap(ivec2 p) { return texelFetch(tIn, clamp(p, ivec2(0), ivec2(uIn) - 1), 0).rgb; }
float luma(vec3 c) { return c.g + .5 * (c.r + c.b); }
// edge direction and strength of one of the four quadrants around the pixel; (a, b, c, d, e) = up, left, centre, right, down
void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) {
  float dx = d - b, lx = clamp(abs(dx) / max(max(abs(d - c), abs(c - b)), 1. / 65536.), 0., 1.);
  float dy = e - a, ly = clamp(abs(dy) / max(max(abs(e - c), abs(c - a)), 1. / 65536.), 0., 1.);
  dir += vec2(dx, dy) * w;
  len += (lx * lx + ly * ly) * w;
}
void add(inout vec3 sum, inout float wsum, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
  vec2 v = vec2(dot(off, dir), dot(off, vec2(-dir.y, dir.x))) * len;
  float d2 = min(dot(v, v), clp);
  float wb = .4 * d2 - 1., wa = lob * d2 - 1.;
  float w = (1.5625 * wb * wb - .5625) * wa * wa;
  sum += c * w; wsum += w;
}
void main() {
  vec2 pp = gl_FragCoord.xy * uIn / uOut - .5, fp = floor(pp), f = pp - fp;
  ivec2 p = ivec2(fp);
  //     b c
  //   e f g h
  //   i j k l
  //     n o
  vec3 b = tap(p + ivec2(0, -1)), c = tap(p + ivec2(1, -1));
  vec3 e = tap(p + ivec2(-1, 0)), F = tap(p), g = tap(p + ivec2(1, 0)), h = tap(p + ivec2(2, 0));
  vec3 i = tap(p + ivec2(-1, 1)), j = tap(p + ivec2(0, 1)), k = tap(p + ivec2(1, 1)), l = tap(p + ivec2(2, 1));
  vec3 n = tap(p + ivec2(0, 2)), o = tap(p + ivec2(1, 2));
  float bL = luma(b), cL = luma(c), eL = luma(e), fL = luma(F), gL = luma(g), hL = luma(h);
  float iL = luma(i), jL = luma(j), kL = luma(k), lL = luma(l), nL = luma(n), oL = luma(o);
  vec2 dir = vec2(0.); float len = 0.;
  edge(dir, len, (1. - f.x) * (1. - f.y), bL, eL, fL, gL, jL);
  edge(dir, len, f.x * (1. - f.y), cL, fL, gL, hL, kL);
  edge(dir, len, (1. - f.x) * f.y, fL, iL, jL, kL, nL);
  edge(dir, len, f.x * f.y, gL, jL, kL, lL, oL);
  float d2 = dot(dir, dir);
  dir = d2 < 1. / 32768. ? vec2(1., 0.) : dir * inversesqrt(d2);
  len *= .5; len *= len;
  float stretch = 1. / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1. + (stretch - 1.) * len, 1. - .5 * len);
  float lob = .5 - .29 * len, clp = 1. / lob;
  vec3 sum = vec3(0.); float w = 0.;
  add(sum, w, vec2(0., -1.) - f, dir, len2, lob, clp, b);
  add(sum, w, vec2(1., -1.) - f, dir, len2, lob, clp, c);
  add(sum, w, vec2(-1., 0.) - f, dir, len2, lob, clp, e);
  add(sum, w, -f, dir, len2, lob, clp, F);
  add(sum, w, vec2(1., 0.) - f, dir, len2, lob, clp, g);
  add(sum, w, vec2(2., 0.) - f, dir, len2, lob, clp, h);
  add(sum, w, vec2(-1., 1.) - f, dir, len2, lob, clp, i);
  add(sum, w, vec2(0., 1.) - f, dir, len2, lob, clp, j);
  add(sum, w, vec2(1., 1.) - f, dir, len2, lob, clp, k);
  add(sum, w, vec2(2., 1.) - f, dir, len2, lob, clp, l);
  add(sum, w, vec2(0., 2.) - f, dir, len2, lob, clp, n);
  add(sum, w, vec2(1., 2.) - f, dir, len2, lob, clp, o);
  // no ringing: stay within the four nearest pixels
  gl_FragColor = vec4(clamp(sum / w, min(min(F, g), min(j, k)), max(max(F, g), max(j, k))), 1.);
}`;

const RCAS = /* glsl */`
uniform sampler2D tIn;
uniform vec2 uIn, uOrg;     // size of the picture, corner of the stage on the canvas
uniform float uSharp;       // exp2(-stops)
${GRADE_GLSL}
vec3 tap(ivec2 p) { return texelFetch(tIn, clamp(p, ivec2(0), ivec2(uIn) - 1), 0).rgb; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy - uOrg);
  vec3 e = tap(p), b = tap(p + ivec2(0, -1)), d = tap(p + ivec2(-1, 0)), f = tap(p + ivec2(1, 0)), h = tap(p + ivec2(0, 1));
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
  // how far the sharpening may go before a channel leaves 0..1 (guarded: pure black or white would divide by zero)
  vec3 toMin = min(mn, e) / max(4. * mx, 1e-4), toMax = (1. - max(mx, e)) / min(4. * mn - 4., -1e-4);
  vec3 lobe3 = max(-toMin, toMax);
  float lobe = max(-.1875, min(max(lobe3.r, max(lobe3.g, lobe3.b)), 0.)) * uSharp;
  gl_FragColor = vec4(nmGrade((lobe * (b + d + f + h) + e) / (4. * lobe + 1.), (gl_FragCoord.xy - uOrg) / uIn), 1.);
}`;

const COPY = /* glsl */`
uniform sampler2D tIn;
uniform vec2 uOut, uOrg;
${GRADE_GLSL}
void main() { vec2 st = (gl_FragCoord.xy - uOrg) / uOut; gl_FragColor = vec4(nmGrade(texture2D(tIn, st).rgb, st), 1.); }`;

let small = null, big = null, scene, cam, quad, mats;

function build() {
  const v2 = () => ({ value: new THREE.Vector2() });
  const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { tIn: { value: null }, ...uniforms }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  mats = { easu: mk(EASU, { uIn: v2(), uOut: v2() }), rcas: mk(RCAS, { uIn: v2(), uOrg: v2(), uSharp: { value: 1 }, ...gradeU }), copy: mk(COPY, { uOut: v2(), uOrg: v2(), ...gradeU }) };
  // The small picture must look exactly like the canvas did: display-encoded 8-bit colour, blended as such, from the
  // same shader programs. three.js does that for the canvas and for XR targets only, hence the flag; naming the
  // storage RGBA8 keeps it from encoding a second time.
  small = new THREE.WebGLRenderTarget(4, 4, { samples: FSR.samples, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', generateMipmaps: false });
  small.isXRRenderTarget = true;
  scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false;
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mats.copy); quad.frustumCulled = false; scene.add(quad);
}

/** The target to draw the level into, for a stage of w x h canvas pixels at the given render scale. */
export function sceneTarget(renderer, w, h, scale) {
  if (!small) build();
  const sw = Math.max(4, Math.round(w * scale)), sh = Math.max(4, Math.round(h * scale));
  small.setSize(sw, sh); // reallocates only when the size changed
  // the depth is thrown away after the frame: don't resolve it too (the flag is lost with the graphics context)
  renderer.properties.get(small).__ignoreDepthValues = true;
  resInfo.scene = `${sw}x${sh}`;
  return small;
}

/** Brings the small picture onto the canvas, into the rectangle x, y, w, h (canvas pixels, y up). */
export function present(renderer, x, y, w, h) {
  const same = small.width === w && small.height === h, fsr = kind === 'fsr' && !same;
  resInfo.up = same ? 'native' : kind;
  const pr = renderer.getPixelRatio();
  const draw = (m, input) => { m.uniforms.tIn.value = input.texture; quad.material = m; renderer.render(scene, cam); };
  if (fsr) {
    big ??= new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false });
    big.setSize(w, h);
    mats.easu.uniforms.uIn.value.set(small.width, small.height); mats.easu.uniforms.uOut.value.set(w, h);
    renderer.setRenderTarget(big); draw(mats.easu, small);
  } else if (big) { big.dispose(); big = null; } // at 100 % its memory goes back to the graphics card
  renderer.setRenderTarget(null);
  renderer.setViewport(x / pr, y / pr, w / pr, h / pr);
  if (fsr) {
    const u = mats.rcas.uniforms; u.uIn.value.set(w, h); u.uOrg.value.set(x, y); u.uSharp.value = 2 ** -Math.max(0, FSR.sharp60 + (FSR.sharp85 - FSR.sharp60) * (small.width / w - 0.6) / 0.25);
    draw(mats.rcas, big);
  } else { const u = mats.copy.uniforms; u.uOut.value.set(w, h); u.uOrg.value.set(x, y); draw(mats.copy, small); }
}

export function initUpscaler() {
  let k = new URLSearchParams(location.search).get('up');
  if (!k) try { k = localStorage.getItem(KEY); } catch (e) { /* storage unavailable */ }
  if (KINDS.includes(k)) kind = k;
}
export function cycleUpscaler() {
  kind = KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length];
  try { localStorage.setItem(KEY, kind); } catch (e) { /* storage unavailable */ }
  return kind;
}
export const upscalerLabel = () => (kind === 'fsr' ? 'FSR 1' : 'smooth (no FSR)');
