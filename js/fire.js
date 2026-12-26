// Seraphfall — animated fire for torches, braziers, campfires and hellfire fissures (ADR 0012).
//
// A flame is a small cluster of camera-facing quads ("tongues") drawn with one shared shader:
// two octaves of scrolling value noise bend and tear a teardrop-shaped body, and a heat ramp
// colours it from a deep outer tint over a bright mid tone to a white-hot core. Tongues stand at
// slightly different 3D spots inside the fire's footprint, so the fire has parallax and depth as
// the camera follows the hero, and each one flickers on its own phase (seeded from its world
// position, so no per-mesh state is needed). A soft additive halo sits behind each fire.
//
// Fires honour the fog of war: they sample the same visibility map as every other material
// (lighting.js) and are dim in remembered rooms and invisible in rooms never seen.
//
// makeFire(r, h, palette) is a drop-in for the old cone flames: the returned group sits where the
// cone's centre was, r is the old cone radius and h its height. Keep it as decor userData.flame so
// lighting.js hangs a point light on it.
import * as THREE from 'three';

export const FIRE = {
  widthMul: 2.9,     // quad width per unit of old cone radius
  heightMul: 1.25,   // quad height per unit of old cone height (screen-aligned, so a bit shorter than 3D)
  speed: 2.6,        // upward scroll of the noise
  tongues: 3,        // quads per fire (main body + side licks)
  halo: 0.32,        // brightness of the soft glow behind
};

// deep (edges) -> mid -> core (white-hot). Strength scales the additive output.
export const FIRE_PALETTES = {
  torch:    { deep: 0xb82006, mid: 0xff7a14, core: 0xffe8a0, glow: 0xff7a20, k: 0.95 },
  campfire: { deep: 0xb02806, mid: 0xff8420, core: 0xffeab0, glow: 0xff8a30, k: 0.85 },
  hell:     { deep: 0x8a0802, mid: 0xff4206, core: 0xffb030, glow: 0xff3a08, k: 1.05 },
  heaven:   { deep: 0xffa030, mid: 0xffe2a0, core: 0xffffff, glow: 0xffedc0, k: 1.0 },
  gold:     { deep: 0xc07a10, mid: 0xffc850, core: 0xfff8e0, glow: 0xffe0a0, k: 0.85 },
};

const uTime = { value: 0 };
/** Advance all fires; main.js calls it once per frame. */
export function updateFire(t) { uTime.value = t; }

const VERT = /* glsl */`
  uniform float uTime;
  varying vec2 vUv;
  varying float vSeed;
  varying vec2 vWorldXZ;
  void main() {
    vUv = uv;
    vec3 wp = modelMatrix[3].xyz;
    vWorldXZ = wp.xz;
    vSeed = fract(sin(dot(wp, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
    // the whole flame breathes a little, each on its own phase
    float breathe = 1.0 + 0.07 * sin(uTime * 11.0 + vSeed * 40.0) + 0.05 * sin(uTime * 6.7 + vSeed * 17.0);
    vec4 mv = viewMatrix * vec4(wp, 1.0);
    // camera-facing quad anchored at its base; nudged towards the camera so walls and floors don't cut it
    mv.xy += vec2(position.x * sx, position.y * sy * breathe);
    mv.z += 0.35 * sx;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */`
  uniform float uTime;
  uniform vec3 uDeep, uMid, uCore;
  uniform float uK, uSpeed;
  uniform sampler2D uVisMap;
  uniform vec2 uVisSize;
  uniform float uVisOn, uVisMem;
  varying vec2 vUv;
  varying float vSeed;
  varying vec2 vWorldXZ;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return v;
  }

  void main() {
    float y = vUv.y * 1.1 - 0.1, x = vUv.x - 0.5; // the lowest tenth of the quad rounds the base off
    float t = uTime * uSpeed + vSeed * 100.0;
    // big slow sway plus fine turbulence; both grow with height so the base stays planted
    float sway = (fbm(vec2(vSeed * 9.0, y * 1.2 - t * 0.35)) - 0.5) * 0.35;
    float turb = (fbm(vec2(x * 5.0, y * 3.5 - t)) - 0.5) * 0.45;
    x += (sway + turb) * max(y, 0.0);
    // teardrop body: round at the bottom, a tapering tongue towards the top
    float w = y < 0.15
      ? 0.34 * sqrt(max(0.0, 1.0 - pow((y - 0.15) / 0.25, 2.0)))   // round bulb at the base
      : 0.34 * pow(max(1.0 - y, 0.0) / 0.85, 0.6);                  // tapering tongue above
    float body = 1.0 - smoothstep(w * 0.15, w, abs(x));
    // tear the upper half into licks that rise and break off
    float n = fbm(vec2(x * 7.0 + vSeed * 3.0, y * 4.0 - t * 1.6));
    float heat = body * (1.0 - smoothstep(0.35, 1.0, y + (n - 0.5) * 0.9));
    heat = clamp(heat * 1.5 - (1.0 - n) * 0.35 * max(y, 0.0), 0.0, 1.0);
    if (heat < 0.01) discard;
    vec3 col = mix(uDeep, uMid, smoothstep(0.0, 0.55, heat));
    col = mix(col, uCore, smoothstep(0.8, 1.0, heat) * (1.0 - y * 0.8));
    float a = smoothstep(0.0, 0.35, heat);
    float vis = 1.0;
    if (uVisOn > 0.5) {
      vec2 v = texture2D(uVisMap, (vWorldXZ + 0.5) / uVisSize).rg;
      vis = mix(v.g * uVisMem, 1.0, v.r);
    }
    gl_FragColor = vec4(col * a * uK * vis, 1.0);
  }
`;

const HALO_FRAG = /* glsl */`
  uniform float uTime;
  uniform vec3 uMid;
  uniform float uK;
  uniform sampler2D uVisMap;
  uniform vec2 uVisSize;
  uniform float uVisOn, uVisMem;
  varying vec2 vUv;
  varying float vSeed;
  varying vec2 vWorldXZ;
  void main() {
    vec2 p = vUv - vec2(0.5, 0.42);
    float r = length(p * vec2(1.0, 0.8));
    float pulse = 0.85 + 0.15 * sin(uTime * 9.0 + vSeed * 30.0) * sin(uTime * 4.3 + vSeed * 11.0);
    float a = exp(-r * r * 9.0) * smoothstep(0.5, 0.3, r) * pulse;
    float vis = 1.0;
    if (uVisOn > 0.5) {
      vec2 v = texture2D(uVisMap, (vWorldXZ + 0.5) / uVisSize).rg;
      vis = mix(v.g * uVisMem, 1.0, v.r);
    }
    gl_FragColor = vec4(uMid * a * uK * vis, 1.0);
  }
`;

// unit quad from x -0.5..0.5, y 0..1 (anchored at the base)
const QUAD = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
// The shader turns the quad to the camera around its anchor and lets it breathe, so its real extent is
// about one quad size around the anchor in any direction: bounds that wide let three cull fires out of
// view (ADR 0058; before, every flame of the depth was drawn every frame, ~300 draw calls in the cellars).
QUAD.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.4);

const mats = new Map();
function material(kind, halo) {
  const key = kind + (halo ? ':halo' : '');
  if (mats.has(key)) return mats.get(key);
  const p = FIRE_PALETTES[kind] ?? FIRE_PALETTES.torch;
  const m = new THREE.ShaderMaterial({
    uniforms: {
      uTime, uSpeed: { value: FIRE.speed },
      uDeep: { value: new THREE.Color(p.deep) }, uMid: { value: new THREE.Color(halo ? p.glow : p.mid) },
      uCore: { value: new THREE.Color(p.core) }, uK: { value: halo ? FIRE.halo : p.k },
      // filled with the shared visibility map by lighting.js' Material.prototype.onBeforeCompile
      uVisMap: { value: null }, uVisSize: { value: new THREE.Vector2(1, 1) }, uVisOn: { value: 0 }, uVisMem: { value: 0.3 },
    },
    vertexShader: VERT, fragmentShader: halo ? HALO_FRAG : FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mats.set(key, m);
  return m;
}

function quad(mat, w, h, x, y, z) {
  const m = new THREE.Mesh(QUAD, mat);
  m.scale.set(w, h, 1); m.position.set(x, y, z);
  m.frustumCulled = true; // QUAD's bounding sphere covers what the shader does to the vertices
  m.renderOrder = 2; m.castShadow = false;
  return m;
}

/**
 * An animated fire. The group's origin is where the old cone's centre was.
 * @param {number} r    old cone radius (half the fire's width at its base)
 * @param {number} h    old cone height
 * @param {string} kind 'torch' | 'campfire' | 'hell' | 'gold'
 */
export function makeFire(r, h, kind = 'torch') {
  const g = new THREE.Group();
  const p = FIRE_PALETTES[kind] ?? FIRE_PALETTES.torch;
  const W = r * FIRE.widthMul, H = h * FIRE.heightMul, base = -h / 2 - H * 0.08;
  const mat = material(kind, false);
  g.add(quad(material(kind, true), W * 2.4, H * 1.5, 0, base - H * 0.15, 0));
  g.add(quad(mat, W, H, 0, base, 0));
  // side licks at different spots in the footprint: they give the fire volume and parallax
  for (let i = 1; i < FIRE.tongues; i++) {
    const a = i * 2.4 + Math.random() * 0.6, d = r * (0.35 + Math.random() * 0.25), s = 0.55 + Math.random() * 0.2;
    g.add(quad(mat, W * s * 0.9, H * s, Math.cos(a) * d, base, Math.sin(a) * d));
  }
  g.userData.shaderFire = true;
  g.userData.embers = [p.mid, p.core];
  return g;
}
