// Seraphfall — animated biome backdrops: what you see in the void where the level has no geometry.
// One procedural fragment shader per biome, rendered into a screen-sized target every frame and
// used as scene.background. Layers drift with the camera at different speeds (parallax), so the
// void reads as depth rather than a painted wall. See docs/adr/0004-procedural-biome-backdrops.md.
//
//   forest (1-2):          looking down into the black wood: canopy clumps rimmed by moonlight, mist drifting
//                          between them, fireflies; under the roots (depth 2): earth, root tangles, rising spores
//   cellar (3-4) and town: a lively night sky (twinkling stars, Milky Way, shooting stars, wisps)
//   hell (5-6):            an abyss of glowing ash, rising sparks, lava veins pulsing far below and,
//                          now and then, the huge shadow of a chain or a fallen angel's wing
//   heaven (7-8):          a sea of clouds far below the floating paths, torn by rifts of the void (corruption-aware);
//                          the golden rings of the celestial machinery are real geometry (heaven.js)
// Transition depths mix in the next biome: embers rise into depth 4, heavenly light falls into depth 6.
import { sceneTarget, present } from './fsr.js';
import { GRADE_GLSL, gradeU } from './grade.js';
import { renderScale, resInfo } from './resscale.js';
import * as THREE from 'three';
import { parkFoes, unparkFoes } from './parkfoes.js';
import { stageRect } from './view.js';
import { G } from './state.js';
import { W, H } from './dungeon.js';
import { skyState } from './weather.js';

// ---------------------------------------------------------------- tuning
export const BACKDROP = {
  scale: 1,                      // render-target size relative to CSS pixels (1 = crisp stars, cheaper on HiDPI)
  // the window around the 16:9 stage (ADR 0080): the backdrop fills it, only the playfield is cut to 16:9
  edgeFade: 56,                  // CSS px over which the playfield fades into the backdrop at a cut edge (0 = hard edge)
  outerDim: 0,                   // 0..1: darken the backdrop outside the stage (0 = seamless)
  shadowEvery: [9, 20],          // hell: seconds between giant shadows
  shadowDur: [17, 24],           // hell: seconds a shadow takes to drift through
  shadowParallax: 0.55,
  // fog colour per biome, matched to the backdrop so far geometry fades into the sky
  fog: { forest: 0x070d10, roots: 0x0a0705, cellar: 0x0b0e20, town: 0x0b0e20, hell: 0x170504, heaven: 0x16245a, heavenCorrupt: 0x12081e, radiant: 0xd8b06a },
};

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uT, uViewH, uAspect, uMode, uBleed, uClean, uDark, uDim, uCalm, uShA, uRad, uTurn;
uniform float uDay, uDusk, uCover, uFlash; // the town's day-night cycle and weather (weather.js)
uniform vec2 uOff;
uniform vec4 uSh;

const float TAU = 6.2831853;
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// one star per grid cell (some cells empty); p in world units, dens = cells per unit, size in world units
float stars(vec2 p, float dens, float size, float fill, float seed, float glint) {
  vec2 q = p * dens, c = floor(q), f = fract(q);
  if (h21(c + seed * 1.37) > fill) return 0.;
  vec2 r = h22(c + seed);
  vec2 d = (f - (.15 + .7 * r)) / dens;
  float m = h21(c * 1.71 + seed);
  float mag = .2 + pow(m, 4.) * 1.6;
  float tw = .55 + .45 * sin(uT * (1. + 3.5 * r.x) + TAU * r.y);
  float s = size * (.6 + m);
  float dist = length(d);
  float b = smoothstep(s, 0., dist) + .12 * exp(-dist / (s * 3.));
  // four-point glint on the brightest stars
  if (glint > 0. && m > .82) {
    float g = exp(-abs(d.y) / (s * .18)) * exp(-abs(d.x) / (s * 6.)) + exp(-abs(d.x) / (s * .18)) * exp(-abs(d.y) / (s * 6.));
    b += g * glint * .6;
  }
  return b * mag * tw;
}

// rising (or falling) motes: sparks, embers, light
float motes(vec2 p, vec2 cell, float speed, float fill, float size, float seed) {
  p.y -= uT * speed;
  vec2 q = p / cell, c = floor(q), f = fract(q);
  if (h21(c + seed) > fill) return 0.;
  vec2 r = h22(c * 1.3 + seed);
  float x = .2 + .6 * r.x + .12 * sin(uT * (.7 + r.y) + r.x * TAU);
  vec2 d = (f - vec2(x, .2 + .6 * r.y)) * cell;
  d.y *= .45;                                  // stretched: motion streak
  float life = .5 + .5 * sin(uT * (2. + 3. * r.y) + r.x * 40.);
  return smoothstep(size, 0., length(d)) * life;
}

// a shooting star in screen space; one per slot of 'period' seconds, some slots empty
float shoot(vec2 st, float period, float seed, float halfW, float halfH) {
  float t = uT / period + seed, id = floor(t), s = (t - id) * period;
  if (h11(id * 7.13 + seed) > .6 || s > 1.1) return 0.;
  vec2 a = (h22(vec2(id, seed * 3.1)) - .5) * vec2(halfW * 1.6, halfH * 1.4) + vec2(0., halfH * .35);
  float ang = .45 + h11(id * 3.3 + seed) * .55;
  vec2 dir = vec2(cos(ang) * (h11(id + seed * 9.) > .5 ? 1. : -1.), -sin(ang));
  vec2 head = a + dir * s * 15.;
  vec2 v = st - head;
  float along = dot(v, -dir), perp = abs(dot(v, vec2(-dir.y, dir.x)));
  float len = 3.2;
  float tail = step(0., along) * smoothstep(len, 0., along) + exp(-length(v) / .05);
  return tail * exp(-perp / .035) * smoothstep(1.1, .7, s) * smoothstep(0., .08, s);
}

// giant shadows drifting through hell: 0 = hanging chain, 1 = torn angel wing
float chainSD(vec2 p) {
  p.y += sin(p.x * .05 + uT * .2) * 1.2;                     // slow sway along the chain
  float s = 2.1;
  float xe = p.x - 2. * s * floor(p.x / (2. * s) + .5);      // ring links
  float ring = abs(length(vec2(xe / 1.45, p.y / .82)) - 1.) * .9 - .2;
  float xo = p.x - s - 2. * s * floor((p.x - s) / (2. * s) + .5); // links seen edge-on
  vec2 b = abs(vec2(xo, p.y)) - vec2(1.55, .2);
  float bar = length(max(b, 0.)) + min(max(b.x, b.y), 0.);
  return min(ring, bar);
}
float wingMask(vec2 p) {
  float r = length(p), a = atan(p.y, p.x);                    // shoulder at the origin, wing fans out to +x
  if (a < -.55 || a > 1.75) return 0.;
  float k = (a + .55) / 2.3;
  float R = 11. * (.42 + .58 * sin(k * 3.14159)) + 2.2 * smoothstep(.6, 0., k);
  float fr = fract(k * 11.);
  R -= 2.4 * fr * fr * smoothstep(.65, .2, k);                // primaries along the lower edge
  float m = smoothstep(.5, -.5, r - R) * smoothstep(.4, 1.2, r);
  m *= 1. - .85 * smoothstep(.02, 0., abs(fr - .5) - .44) * smoothstep(.6, .25, k) * smoothstep(R * .45, R * .8, r); // gaps
  m *= smoothstep(.28, .45, noise(p * .55 + 3.));             // torn, holes burnt through
  return m;
}

vec3 nightSky(vec2 st, vec2 halfS) {
  vec3 col = mix(vec3(.012, .016, .045), vec3(.035, .03, .085), vUv.y);
  // Milky Way: a soft diagonal band of nebula, very far away
  vec2 far = st + uOff * .12 + vec2(uT * .04, uT * .012);
  float bandD = dot(far, normalize(vec2(.5, 1.)));
  float band = exp(-bandD * bandD / 40.);
  float neb = fbm(far * .16 + vec2(uT * .006, 0.));
  float neb2 = fbm(far * .45 - vec2(0., uT * .01));
  col += band * (vec3(.10, .07, .20) * neb + vec3(.05, .12, .16) * neb2 * neb) * 1.4;
  col *= 1. - band * smoothstep(.55, .75, fbm(far * .7 + 7.)) * .45;     // dark dust lanes
  // star layers, nearest twinkles most
  col += vec3(.75, .8, 1.) * stars(st + uOff * .12 + vec2(uT * .04, uT * .012), 2.2, .035, .5, 1., 0.) * (.5 + band);
  col += vec3(1., .95, .85) * stars(st + uOff * .25 + vec2(uT * .05, 0.), 1.1, .05, .45, 7., .6);
  col += vec3(.85, .9, 1.) * stars(st + uOff * .4, .55, .07, .4, 13., 1.);
  // shooting stars
  float sh = shoot(st, 3.7, .17, halfS.x, halfS.y) + shoot(st, 5.9, .61, halfS.x, halfS.y);
  col += vec3(.9, .95, 1.) * sh * (1. - uCalm * .6);
  // thin wisps of cloud drifting past, dark against the stars and faintly moonlit at the edge
  vec2 cp = st + uOff * .55 + vec2(uT * .35, uT * .08);
  float cl = fbm(cp * vec2(.09, .22));
  float wisp = smoothstep(.55, .72, cl);
  col = mix(col, vec3(.02, .025, .05), wisp * .75);
  col += vec3(.06, .07, .12) * smoothstep(.5, .58, cl) * (1. - wisp);
  return col;
}

vec3 hellAbyss(vec2 st, vec2 halfS) {
  vec3 col = vec3(.03, .006, .004);
  // lava veins far below, slowly flowing; the light pulses along them like a heartbeat
  vec2 p = st + uOff * .22;
  vec2 w = vec2(fbm(p * .11 + vec2(uT * .02, 0.)), fbm(p * .11 + vec2(5.2, 1.3) - uT * .015));
  float n = fbm(p * .085 + w * 1.7);
  float ridge = 1. - abs(n * 2. - 1.);
  float beat = pow(.5 + .5 * sin(uT * 1.9 - n * 22. + w.x * 8.), 3.);
  float pulse = .35 + .65 * beat;
  vec3 lava = vec3(.95, .18, .03) * pow(ridge, 14.) * 1.2 + vec3(1., .62, .2) * pow(ridge, 60.) * 1.3;
  col += lava * pulse * .55;
  col += vec3(.22, .03, .01) * pow(ridge, 3.) * .35;           // red glow pooled around the veins
  // shadow of a chain or wing passing between us and the lava
  if (uShA > 0.) {
    vec2 q = rot(-uSh.z) * (st - uSh.xy);
    float m = uSh.w < .5 ? smoothstep(.35, -.25, chainSD(q / 1.15)) : wingMask(q);
    col *= 1. - m * uShA * .92;
    col += vec3(.5, .1, .02) * m * (1. - m) * 1.6 * uShA;     // ember-lit rim so the shape reads on dark ash
  }
  // glowing ash haze rising through the abyss
  vec2 ap = st + uOff * .45 - vec2(0., uT * .35);
  float ash = fbm(ap * .22 + vec2(sin(uT * .05) * 2., 0.));
  col += vec3(.38, .09, .03) * smoothstep(.42, .85, ash) * .55;
  col = mix(col, vec3(.05, .03, .03), smoothstep(.6, .9, fbm(ap * .5 + 11.)) * .5);   // drifting soot
  // ash flakes and sparks, nearer layers rise faster
  col += vec3(.55, .32, .2) * motes(st + uOff * .6, vec2(1.6, 1.6), .45, .35, .06, 3.) * .6;
  col += vec3(1., .5, .12) * motes(st + uOff * .75, vec2(1.2, 1.5), .9, .28, .05, 7.) * 1.4;
  col += vec3(1., .75, .3) * motes(st + uOff * .9, vec2(2., 2.4), 1.6, .2, .045, 11.) * 1.8;
  return col;
}

// heaven: one deck of clouds far below the floating paths, lit from the radiance at the upper left
vec3 cloudDeck(vec2 p, float scale, float cover, vec3 lit, vec3 shade, out float a) {
  float n = fbm(p * scale);
  float n2 = fbm(p * scale + vec2(.05, -.07));                 // a step toward the light
  a = smoothstep(cover, cover + .2, n);
  float rim = clamp((n - n2) * 7. + .45, 0., 1.);
  return mix(shade, lit, rim) * (.85 + .3 * smoothstep(cover + .1, cover + .4, n));
}

vec3 heavenSky(vec2 st, vec2 halfS) {
  float cl = uClean;
  // the deep below the clouds
  vec3 col = mix(vec3(.025, .008, .045), vec3(.1, .16, .38), cl) * (.75 + .35 * vUv.y);
  vec3 litC = mix(vec3(.42, .27, .55), vec3(.86, .88, .97), cl);
  vec3 shC = mix(vec3(.08, .03, .13), vec3(.36, .44, .7), cl);
  vec2 drift = vec2(uT * .09, uT * .025);
  float a;
  // three decks of cloud, the nearer ones bigger, brighter and drifting faster (parallax)
  vec3 c1 = cloudDeck(st + uOff * .2 + drift, .11, .42, litC * .7, shC * .7, a);         col = mix(col, c1, a * .85);
  vec3 c2 = cloudDeck(st + uOff * .38 + drift * 1.7 + 31., .075, .47, litC * .85, shC * .85, a); col = mix(col, c2, a * .9);
  vec3 c3 = cloudDeck(st + uOff * .6 + drift * 2.6 + 77., .05, .53, litC, shC, a);       col = mix(col, c3, a * .92);
  // the radiance and its slowly turning rays
  vec2 c = st + uOff * .08 - vec2(-halfS.x * .7, halfS.y * .8);
  float r = length(c), ang = atan(c.y, c.x);
  vec3 gold = mix(vec3(.72, .32, .9), vec3(1., .84, .5), cl);
  col += gold * exp(-r / 11.) * mix(.18, .4, cl);
  float ray = (.5 + .5 * sin(ang * 11. + uT * .1)) * (.5 + .5 * sin(ang * 5. - uT * .07 + 1.3));
  col += gold * pow(ray, 3.) * exp(-r / 20.) * mix(.1, .22, cl);
  // the void breaking through: black tears in the cloud sea rimmed with violet, narrowing as heaven is cleansed
  vec2 tp = st + uOff * .3 + drift * 1.2;
  float v = 1. - abs(fbm(tp * .06 + 5.) * 2. - 1.);
  float open = 1. - cl * .8;
  float tear = smoothstep(.95 - .03 * open, .99, v) * open;
  col += vec3(.5, .12, .85) * smoothstep(.86, .97, v) * .55 * open * (.75 + .25 * sin(uT * 1.7));
  col = mix(col, vec3(.008, 0., .016), tear);
  // motes of light rising from below, and now and then a falling star
  col += gold * motes(st + uOff * .75, vec2(1.8, 2.), .35, .3, .06, 5.) * .9;
  col += gold * (shoot(st, 6.3, .33, halfS.x, halfS.y) + shoot(st, 8.9, .71, halfS.x, halfS.y)) * .6;
  // the Archon's radiance (opening.js): the clouds burn white-gold and light breaks out from behind the sanctum
  if (uRad > 0.) {
    float lum = dot(col, vec3(.35, .45, .2));
    vec3 blaze = mix(vec3(.93, .66, .3), vec3(1., .97, .86), smoothstep(.15, .9, lum));
    float rr = length(st) / halfS.y, an = atan(st.y, st.x) + uTurn;
    float beams = pow(.5 + .5 * sin(an * 9. + uT * .13), 3.) * .6 + pow(.5 + .5 * sin(an * 4. - uT * .09 + 2.), 4.) * .5;
    blaze += vec3(1., .9, .62) * (beams * .28 * smoothstep(.1, 1.1, rr) + .3 * exp(-rr * 1.6));
    col = mix(col, blaze, uRad * .92);
  }
  return col * (1. - uDark * .92);
}

vec3 forestDeep(vec2 st, vec2 halfS) {
  if (uBleed > 0.) {                             // depth 2: under the roots, earth and spores
    vec3 col = vec3(.022, .015, .01);
    vec2 p = st + uOff * .3;
    float n = fbm(p * .18);
    float vein = 1. - abs(fbm(p * .09 + vec2(3.1, 0.)) * 2. - 1.);           // great roots far away
    col = mix(col, vec3(.05, .035, .022), smoothstep(.75, .95, vein));
    col *= .75 + .5 * n;
    vec2 q = st + uOff * .55;
    float near = 1. - abs(fbm(q * .16 + 9.) * 2. - 1.);
    col = mix(col, vec3(.012, .008, .005), smoothstep(.82, .97, near) * .9); // nearer root tangles, black
    col += vec3(.1, .9, .7) * motes(st + uOff * .7, vec2(1.8, 2.), .18, .22, .05, 4.) * .55;  // spores rising
    col += vec3(.5, 1., .7) * motes(st + uOff * .85, vec2(2.4, 2.6), .3, .15, .045, 9.) * .4;
    return col;
  }
  vec3 col = vec3(.008, .016, .014);
  // canopy far below: clumps of leaves, their crowns rimmed by moonlight
  vec2 p = st + uOff * .25;
  float c = fbm(p * .14 + vec2(uT * .004, 0.));
  float crowns = smoothstep(.45, .7, c);
  col = mix(col, vec3(.02, .05, .04), crowns);
  col += vec3(.06, .11, .16) * smoothstep(.62, .72, c) * (1. - smoothstep(.72, .85, c)) * (.7 + .3 * sin(uT * .3 + c * 9.));
  // nearer crowns, darker and bigger, swaying a little
  vec2 q = st + uOff * .5 + vec2(sin(uT * .25) * .3, 0.);
  float c2 = fbm(q * .09 + 17.);
  col = mix(col, vec3(.004, .01, .008), smoothstep(.55, .7, c2) * .85);
  col += vec3(.05, .09, .14) * smoothstep(.66, .7, c2) * (1. - smoothstep(.7, .76, c2)) * .8;
  // mist rolling between the trees
  vec2 m = st + uOff * .4 + vec2(uT * .25, uT * .05);
  col += vec3(.06, .08, .1) * smoothstep(.5, .85, fbm(m * vec2(.08, .16))) * .7;
  // fireflies, slow and blinking
  col += vec3(.75, 1., .3) * motes(st + uOff * .65, vec2(2.2, 2.2), .08, .2, .05, 2.) * .9;
  col += vec3(.85, 1., .45) * motes(st + uOff * .8, vec2(3., 3.), .12, .14, .055, 6.) * .8;
  return col;
}

void main() {
  vec2 halfS = vec2(uViewH * uAspect, uViewH) * .5;
  vec2 st = (vUv - .5) * vec2(uViewH * uAspect, uViewH);
  vec3 col;
  if (uMode < .5) {
    col = nightSky(st, halfS);
    if (uBleed > 0.) {                           // depth 2: fire breaks in from below
      float low = smoothstep(halfS.y * .4, -halfS.y, st.y);
      col += vec3(.3, .06, .02) * low * (.6 + .4 * fbm(st * .25 - vec2(0., uT * .3))) * uBleed;
      col += vec3(1., .5, .12) * motes(st + uOff * .75, vec2(1.4, 1.6), .9, .22, .05, 7.) * (.4 + low) * uBleed;
    }
    if (uCalm > .5) {                            // town: the stars give way to day, dusk and clouds
      vec3 dayC = mix(vec3(.32, .5, .78), vec3(.55, .72, .95), vUv.y);
      float lowH = 1. - vUv.y;
      col = mix(col, dayC, uDay);
      col += vec3(1., .42, .18) * uDusk * lowH * lowH * .7;
      float cl = fbm(st * .12 + uOff * .3 + vec2(uT * .05, uT * .015));
      vec3 cloudC = mix(vec3(.05, .055, .07), vec3(.55, .58, .64), uDay);
      col = mix(col, cloudC * (.75 + .5 * cl), uCover * (.55 + .45 * smoothstep(.3, .6, cl)));
      col += vec3(.75, .82, 1.) * uFlash * (.6 + .4 * cl);
    }
  } else if (uMode < 1.5) {
    col = hellAbyss(st, halfS);
    if (uBleed > 0.) {                           // depth 6: heavenly light falls from above
      float high = smoothstep(-halfS.y * .2, halfS.y, st.y);
      float shaft = pow(noise(vec2(st.x * .22 + st.y * .12, uT * .12)), 3.) * 2.2;
      col += vec3(1., .85, .55) * shaft * high * .5 * uBleed;
      col += vec3(1., .92, .7) * stars(st + uOff * .3, 1.1, .05, .5, 5., 1.) * high * uBleed;
    }
  } else {
    if (uMode > 2.5) col = forestDeep(st, halfS);
    else col = heavenSky(st, halfS);
  }
  col *= 1. - uDim * .88;                          // the Darkness omen swallows the sky
  vec2 v = vUv - .5;
  col *= 1. - .45 * dot(v, v) * 1.6;                // vignette
  gl_FragColor = vec4(pow(max(col, 0.), vec3(2.2)), 1.);
}`;

// ---------------------------------------------------------------- runtime
let rt, bgScene, bgCam, mat;
const fogA = new THREE.Color(), fogB = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const vR = new THREE.Vector3(), vU = new THREE.Vector3(), vD = new THREE.Vector3();
const prevOff = new THREE.Vector2();
const shadow = { next: 6, active: null, force: null };
const rnd = (a, b) => a + Math.random() * (b - a);

export function initBackdrop(renderer, scene) {
  rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.HalfFloatType }); // half float: no banding in the dark gradients
  // linear target: the shader converts its display-space colours to linear itself (an sRGB target would encode twice)
  mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
    uniforms: {
      uT: { value: 0 }, uViewH: { value: 16 }, uAspect: { value: 16 / 9 }, uMode: { value: 0 },
      uBleed: { value: 0 }, uClean: { value: 1 }, uDark: { value: 0 }, uDim: { value: 0 }, uCalm: { value: 0 },
      uDay: { value: 0 }, uDusk: { value: 0 }, uCover: { value: 0 }, uFlash: { value: 0 },
      uOff: { value: new THREE.Vector2() }, uSh: { value: new THREE.Vector4() }, uShA: { value: 0 }, uRad: { value: 0 }, uTurn: { value: 0 },
    },
  });
  bgScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false; bgScene.add(quad);
  bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  scene.background = rt.texture;
  resizeBackdrop(renderer);
}

// the backdrop covers the whole window, not only the stage (ADR 0080)
export function resizeBackdrop(renderer) {
  if (!rt) return;
  const s = BACKDROP.scale * Math.min(devicePixelRatio, 1.5);
  rt.setSize(Math.max(4, Math.round(innerWidth * s)), Math.max(4, Math.round(innerHeight * s)));
  renderer.setRenderTarget(null);
}

// ---------------------------------------------------------------- frame: backdrop over the window, playfield in the stage
// Pass 1 renders the level with the 16:9 camera into a picture of its own, at the render scale, with the stage's part
// of the backdrop behind it. Pass 2 paints the backdrop over the whole canvas (the window) and FSR puts the level's
// picture onto the stage at full resolution (fsr.js, ADR 0113). Pass 3 lays
// the backdrop back over a thin band inside each cut edge, fading out inward, so the playfield melts into it.
// The backdrop is computed for the window's extent in world units, so inside the stage it lines up exactly.
const FILL_FRAG = /* glsl */`
uniform sampler2D tBg;
uniform vec4 uStage;   // stage in window uv: x0, y0, x1, y1 (y up)
uniform vec4 uFade;    // fade width in uv per side: left, bottom, right, top (0 = no cut there)
uniform float uFull, uDim;
varying vec2 vUv;
${GRADE_GLSL}
void main() {
  vec4 c = texture2D(tBg, vUv);
  bool inside = vUv.x >= uStage.x && vUv.x <= uStage.z && vUv.y >= uStage.y && vUv.y <= uStage.w;
  float a = 1.;
  if (uFull < .5) {
    a = 0.;
    if (uFade.x > 0.) a = max(a, 1. - smoothstep(0., uFade.x, vUv.x - uStage.x));
    if (uFade.y > 0.) a = max(a, 1. - smoothstep(0., uFade.y, vUv.y - uStage.y));
    if (uFade.z > 0.) a = max(a, 1. - smoothstep(0., uFade.z, uStage.z - vUv.x));
    if (uFade.w > 0.) a = max(a, 1. - smoothstep(0., uFade.w, uStage.w - vUv.y));
    if (!inside) a = 1.;
  }
  if (!inside) c.rgb *= 1. - uDim;
  gl_FragColor = vec4(c.rgb, a);
  #include <colorspace_fragment>
  gl_FragColor.rgb = nmGrade(gl_FragColor.rgb, (vUv - uStage.xy) / (uStage.zw - uStage.xy));
}`;
let fillScene, fillMat;
const win = { w: 1, h: 1 }, stg = { x: 0, y: 0, w: 1, h: 1 };
function measure() {
  win.w = innerWidth; win.h = innerHeight;
  const r = stageRect();
  stg.x = r.left; stg.y = r.top; stg.w = r.width || win.w; stg.h = r.height || win.h;
}
export function renderFrame(renderer, scene, camera) {
  if (!rt) { renderer.render(scene, camera); return; }
  if (!fillScene) {
    fillMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FILL_FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { tBg: { value: rt.texture }, uStage: { value: new THREE.Vector4() }, uFade: { value: new THREE.Vector4() }, uFull: { value: 1 }, uDim: { value: 0 }, ...gradeU },
    });
    fillScene = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fillMat); q.frustumCulled = false; fillScene.add(q);
  }
  const W0 = win.w, H0 = win.h, u = fillMat.uniforms;
  const x0 = stg.x / W0, x1 = (stg.x + stg.w) / W0, y0 = 1 - (stg.y + stg.h) / H0, y1 = 1 - stg.y / H0;
  u.uStage.value.set(x0, y0, x1, y1);
  const f = BACKDROP.edgeFade, cut = 0.5; // a side is cut when there is at least half a pixel of window beyond it
  u.uFade.value.set(stg.x > cut ? f / W0 : 0, stg.y > cut ? f / H0 : 0, W0 - stg.x - stg.w > cut ? f / W0 : 0, H0 - stg.y - stg.h > cut ? f / H0 : 0);
  u.uDim.value = BACKDROP.outerDim;
  // the stage in whole canvas pixels, y up
  const pr = renderer.getPixelRatio(), cw = renderer.domElement.width, ch = renderer.domElement.height;
  const px = Math.max(0, Math.round(stg.x * pr)), py = Math.max(0, Math.round((H0 - stg.y - stg.h) * pr));
  const pw = Math.max(1, Math.min(cw - px, Math.round(stg.w * pr))), ph = Math.max(1, Math.min(ch - py, Math.round(stg.h * pr)));
  const ac = renderer.autoClear;
  renderer.autoClear = true;
  // 1) the level, 16:9, small; behind it the part of the backdrop that lies under the stage
  rt.texture.offset.set(x0, y0); rt.texture.repeat.set(x1 - x0, y1 - y0);
  renderer.setRenderTarget(sceneTarget(renderer, pw, ph, renderScale()));
  parkFoes(camera); // far and unseen foes stay out of it
  try { renderer.render(scene, camera); } finally { unparkFoes(); }
  resInfo.calls = renderer.info.render.calls; resInfo.tris = renderer.info.render.triangles; // the passes below reset them
  // 2) the backdrop over the whole window, then the level's picture into the stage
  renderer.setRenderTarget(null);
  renderer.setViewport(0, 0, W0, H0);
  u.uFull.value = 1;
  renderer.render(fillScene, bgCam);
  renderer.autoClear = false;
  present(renderer, px, py, pw, ph);
  // 3) soft edges where the stage is cut
  renderer.setViewport(0, 0, W0, H0);
  if (f > 0 && (u.uFade.value.x || u.uFade.value.y || u.uFade.value.z || u.uFade.value.w)) { u.uFull.value = 0; renderer.render(fillScene, bgCam); }
  renderer.autoClear = ac;
}

function modeOf(b) { return b.id === 'hell' ? 1 : b.id === 'heaven' ? 2 : b.id === 'forest' ? 3 : 0; }

// main.js calls this once per frame, before rendering the scene
export function updateBackdrop(renderer, camera, camTarget, dt) {
  if (!rt) return;
  const u = mat.uniforms, b = G.biome;
  const mode = b ? modeOf(b) : 0;
  u.uT.value = (u.uT.value + dt) % 3600;
  u.uMode.value = mode;
  u.uBleed.value = b?.bleed && b.bleedLook !== false ? 1 : 0;
  u.uCalm.value = !b || b.id === 'town' ? 1 : 0;
  const clean = mode === 2 ? (G._corrK ?? 0) : 1;
  u.uClean.value = clean;
  u.uDark.value = mode === 2 ? (G._bossDark || 0) : 0;
  u.uDim.value = G.skyDim || 0;
  u.uRad.value = mode === 2 ? (G._radiant || 0) : 0;
  const town = skyState.active;
  u.uDay.value = town ? skyState.day : 0; u.uDusk.value = town ? skyState.dusk : 0;
  u.uCover.value = town ? skyState.cover : 0; u.uFlash.value = town ? skyState.flash : 0;
  // the backdrop spans the whole window: scale the camera's world extent by window / stage (ADR 0080)
  measure();
  // a zoomed camera (the Archon's opening) sees more of the sky too, but the sky is far away: it grows less than the level
  const vh = (camera.top - camera.bottom) * (win.h / stg.h) / Math.pow(camera.zoom, 0.45);
  u.uViewH.value = vh; u.uAspect.value = ((camera.right - camera.left) * (win.w / stg.w)) / vh;
  // camera offset from the map centre, in screen-plane world units, for parallax
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  vR.set(e[0], e[1], e[2]); vU.set(e[4], e[5], e[6]);
  vD.set(camTarget.x - W / 2, 0, camTarget.z - H / 2);
  // the camera going around: the sky slides past sideways, and the place keeps its own offset (axes of the play view)
  const turn = G.skyTurn || 0; u.uTurn.value = turn;
  if (turn) { vR.applyAxisAngle(UP, -turn); vU.applyAxisAngle(UP, -turn); }
  const ox = vD.dot(vR) + turn * 14, oy = vD.dot(vU);
  const dox = ox - prevOff.x, doy = oy - prevOff.y;
  prevOff.set(ox, oy);
  u.uOff.value.set(ox, oy);
  updateShadow(mode === 1, dt, dox, doy, vh * u.uAspect.value / 2, vh / 2);
  // fog follows the sky so far geometry fades into it
  const F = BACKDROP.fog;
  if (mode === 2) fogA.set(F.heavenCorrupt).lerp(fogB.set(F.heaven), clean).lerp(fogB.set(F.radiant), u.uRad.value * 0.75).multiplyScalar(1 - u.uDark.value * 0.9);
  else if (town) fogA.copy(skyState.fog);
  else fogA.set(F[b?.variant] ?? F[b?.id] ?? F.cellar);
  fogA.multiplyScalar(1 - u.uDim.value * 0.85);
  if (G.scene?.fog) G.scene.fog.color.copy(fogA);
  renderer.setRenderTarget(rt);
  renderer.render(bgScene, bgCam);
  renderer.setRenderTarget(null);
}

// the giant shadows of hell are driven from here so they can drift and fade smoothly
function updateShadow(on, dt, dox, doy, halfW, halfH) {
  const u = mat.uniforms;
  if (!on) { shadow.active = null; u.uShA.value = 0; return; }
  if (!shadow.active) {
    shadow.next -= dt;
    if (shadow.next > 0 && shadow.force == null) { u.uShA.value = 0; return; }
    const forced = shadow.force != null, type = shadow.force ?? (Math.random() < 0.5 ? 0 : 1);
    shadow.force = null;
    const dir = Math.random() < 0.5 ? 1 : -1, dur = rnd(...BACKDROP.shadowDur);
    const span = halfW + (type ? 14 : 8);
    shadow.active = {
      type, life: forced ? dur * 0.4 : 0, dur,
      x: -dir * span * (forced ? 0.2 : 1), y: rnd(-halfH * 0.5, halfH * 0.5), vx: (2 * dir * span) / dur, vy: rnd(-0.15, 0.15),
      // chains hang steeply; wings tumble slowly
      ang: type ? rnd(-0.6, 0.6) + (dir < 0 ? Math.PI : 0) : (Math.PI / 2) + rnd(-0.35, 0.35), spin: type ? rnd(-0.05, 0.05) : rnd(-0.01, 0.01),
    };
  }
  const s = shadow.active;
  s.life += dt;
  s.x += s.vx * dt - dox * BACKDROP.shadowParallax; s.y += s.vy * dt - doy * BACKDROP.shadowParallax; s.ang += s.spin * dt;
  const k = s.life / s.dur;
  u.uSh.value.set(s.x, s.y, s.ang, s.type);
  u.uShA.value = Math.min(1, Math.sin(Math.PI * Math.min(1, k)) * 1.6);
  if (k >= 1) { shadow.active = null; shadow.next = rnd(...BACKDROP.shadowEvery); u.uShA.value = 0; }
}

// debug: summon a shadow right away ('chain' or 'wing')
export function forceShadow(kind = 'wing') { shadow.active = null; shadow.force = kind === 'chain' ? 0 : 1; }
