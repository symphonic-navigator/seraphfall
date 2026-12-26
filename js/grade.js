// The last touch on the finished picture (Nightmare, ADR 0135): colours drained to stone grey and dark, cold edges.
// Written into the passes that bring the level onto the canvas (fsr.js) and the sky around it (backdrop.js), so it
// costs a few instructions per pixel and no pass of its own. The HUD is HTML and lies above it, untouched.
//
// Two kinds of pixels are spared by both effects: clear red (blood, and the ground warnings the player dodges by) and
// everything that is bright and strongly coloured (fire, loot beams, magic).
export const gradeU = { uDrain: { value: 0 }, uVig: { value: 0 } };

export const GRADE_GLSL = /* glsl */`
uniform float uDrain, uVig;
// c: display-encoded colour; st: place on the 16:9 stage, 0..1 (beyond it on the sky around the stage)
vec3 nmGrade(vec3 c, vec2 st) {
  if (uDrain <= 0. && uVig <= 0.) return c;
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), gb = max(c.g, c.b);
  float red = smoothstep(.07, .2, c.r - gb) * (1. - smoothstep(.4, .58, gb / max(c.r, 1e-3)));
  float hot = smoothstep(.5, .8, (mx - mn) / max(mx, 1e-3)) * smoothstep(.5, .8, mx);
  float keep = max(red, hot);
  float lum = dot(c, vec3(.299, .587, .114));
  c = mix(c, lum * vec3(.94, .99, 1.07), uDrain * (1. - keep));
  float v = smoothstep(.55, 1.25, length((st - .5) * vec2(2., 1.9))) * uVig;
  return c * (1. - v * (1. - .85 * keep)) + vec3(.008, .014, .032) * v * (1. - keep);
}`;
