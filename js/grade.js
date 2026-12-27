// The last touch on the finished picture. Nightmare (ADR 0135): colours drained to stone grey and dark, cold edges.
// Judgement (ADR 0141): everything tips over into black, gold and white, and the edges glow white-hot.
// Written into the passes that bring the level onto the canvas (fsr.js) and the sky around it (backdrop.js), so it
// costs a few instructions per pixel and no pass of its own. The HUD is HTML and lies above it, untouched.
//
// Two kinds of pixels are spared by all of them: clear red (blood, and the ground warnings the player dodges by) and
// everything that is bright and strongly coloured (fire, loot beams, magic).
export const gradeU = { uDrain: { value: 0 }, uVig: { value: 0 }, uGold: { value: 0 }, uHeat: { value: 0 } };

export const GRADE_GLSL = /* glsl */`
uniform float uDrain, uVig, uGold, uHeat;
// c: display-encoded colour; st: place on the 16:9 stage, 0..1 (beyond it on the sky around the stage)
vec3 nmGrade(vec3 c, vec2 st) {
  if (uDrain + uVig + uGold + uHeat <= 0.) return c;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), gb = max(c.g, c.b);
  float red = smoothstep(.07, .2, c.r - gb) * (1. - smoothstep(.4, .58, gb / max(c.r, 1e-3)));
  float hot = smoothstep(.5, .8, (mx - mn) / max(mx, 1e-3)) * smoothstep(.5, .8, mx);
  float keep = max(red, hot);
  float lum = dot(c, vec3(.299, .587, .114));
  c = mix(c, lum * vec3(.94, .99, 1.07), uDrain * (1. - keep));
  if (uGold > 0.) { // black, bronze, gold, white: by brightness alone, the darks a touch deeper
    float k = lum * mix(.8, 1.06, smoothstep(.02, .3, lum));
    vec3 g = mix(vec3(0.), vec3(.46, .285, .09), smoothstep(0., .32, k));
    g = mix(g, vec3(.93, .73, .36), smoothstep(.28, .66, k)); g = mix(g, vec3(1., .985, .94), smoothstep(.6, .95, k));
    c = mix(c, g, uGold * (1. - keep));
  }
  if (uHeat > 0.) { // light eats into the picture from its edges
    float h = smoothstep(.78, 1.42, length((st - .5) * vec2(2., 1.9))) * uHeat * (1. - keep);
    c = c * (1. + 1.0 * h) + vec3(1., .66, .24) * h * h * 1.5 + vec3(1., .9, .7) * h * h * h * 2.;
  }
  float v = smoothstep(.55, 1.25, length((st - .5) * vec2(2., 1.9))) * uVig;
  return c * (1. - v * (1. - .85 * keep)) + vec3(.008, .014, .032) * v * (1. - keep);
}`;
