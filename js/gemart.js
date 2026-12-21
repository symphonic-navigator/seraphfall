// Faceted gem pictures as inline SVG (ADR 0081, Chris 2026-12-21).
// Every colour has its own cut, so a gem reads by shape as well as by colour:
//   ruby = round brilliant, sapphire = oval, emerald = step-cut rectangle, topaz = pear, amethyst = hexagon.
// The tier shows in the stone itself:
//   I-III  damaged: I is dull, chipped at a corner and cracked, II cracked, III one hairline crack
//   IV     flawless and radiant, with a halo ring behind it
//   V      halo plus a crown of light rays
//   VI     double halo, golden rays and star sparkles
// A legendary gem is split down the middle into its two colours with a gold seam.
// No ids (gradients, filters, clip paths) inside the SVG, so any number of copies can sit in one page;
// the soft glow comes from CSS (`.gemsvg.tN` drop-shadow in index.html).
import { GEMS } from './data.js';

const R = 38; // outline radius in the -50..50 view box
const poly = (n, rx, ry, rot = -Math.PI / 2) => Array.from({ length: n }, (_, i) => {
  const a = rot + (i / n) * Math.PI * 2;
  return [Math.cos(a) * rx, Math.sin(a) * ry];
});
// pear: round at the bottom, pointed at the top
const pear = () => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
  const s = Math.sin(a), c = Math.cos(a);
  const w = s < 0 ? 0.62 + 0.38 * (1 + s) : 1; // narrows towards the tip
  return [c * 31 * w, s * (s < 0 ? 44 : 33) + 6];
});
// emerald step cut: a rectangle with cut corners
const step = () => [[-17, -40], [17, -40], [29, -28], [29, 28], [17, 40], [-17, 40], [-29, 28], [-29, -28]];
const CUT = {
  ruby: () => poly(8, R, R, -Math.PI / 2 + Math.PI / 8),
  sapphire: () => poly(10, 33, 42),
  emerald: step,
  topaz: pear,
  amethyst: () => poly(6, 40, 40, 0),
};

// colour helpers
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const css = (rgb) => `rgb(${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const WHITE = [255, 255, 255], BLACK = [0, 0, 0], GREY = [120, 120, 128];
// light from the upper left: k in -1..1, positive = lit
const shade = (base, k) => css(k >= 0 ? mix(base, WHITE, k * 0.62) : mix(base, BLACK, -k * 0.55));
const LIGHT = [-0.55, -0.83];
const lit = (x, y) => { const l = Math.hypot(x, y) || 1; return (x * LIGHT[0] + y * LIGHT[1]) / l; };

const P = (pts) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
const tri = (a, b, c, fill) => `<polygon points="${P([a, b, c])}" fill="${fill}"/>`;

// damage per tier: dullness (mix towards grey), chipped corner, crack lines
const DULL = [0.42, 0.22, 0.08];
const CRACKS = [
  ['M-6,-30 L2,-12 L-4,2 L6,20', 'M18,-6 L8,4 L12,14', 'M-24,8 L-12,12'],
  ['M-10,-26 L-2,-8 L-8,8', 'M16,4 L6,16'],
  ['M8,-22 L2,-6'],
];

// the stone itself: crown facets around a table, shaded by their direction to the light
function stone(cut, c1, c2, t) {
  let out = cut();
  const n = out.length;
  const tab = out.map(([x, y]) => [x * 0.5, y * 0.5 - 3]); // table sits a little up: we look from above-front
  const dull = DULL[t - 1] ?? 0;
  const base = (x) => { const c = x <= 0 || !c2 ? c1 : c2; return dull ? mix(c, GREY, dull) : c; };
  // tier I: knock off the corner that faces the light's opposite side
  let chip = -1;
  if (t === 1) { chip = Math.round(n * 0.18) % n; const [x, y] = out[chip]; out = out.map((p, i) => (i === chip ? [x * 0.7, y * 0.7] : p)); }
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n], ta = tab[i], tb = tab[(i + 1) % n];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const mx = m[0], k = lit(m[0], m[1]);
    const cl = base(mx);
    // three facets per side (kite crown): alternating light gives the sparkle
    s += tri(a, m, ta, shade(cl, k * 0.8 + 0.12));
    s += tri(m, b, tb, shade(cl, k * 0.8 - 0.12));
    s += tri(ta, m, tb, shade(cl, k * 0.45 + 0.05));
  }
  // table: bright upper left, a darker lower right half
  const cx = c2 ? null : base(0);
  if (c2) {
    // split table by colour
    s += `<polygon points="${P(tab)}" fill="${shade(base(-1), 0.28)}"/>`;
    const right = tab.filter(([x]) => x >= 0);
    if (right.length > 1) s += `<polygon points="${P([[0, Math.min(...right.map((p) => p[1]))], ...right, [0, Math.max(...right.map((p) => p[1]))]])}" fill="${shade(base(1), 0.28)}"/>`;
  } else {
    s += `<polygon points="${P(tab)}" fill="${shade(cx, 0.3)}"/>`;
    s += tri(tab[0], tab[Math.floor(n / 2)], tab[Math.floor(n * 0.75)], shade(cx, 0.08));
  }
  // the chip's fracture face: pale, rough
  if (chip >= 0) {
    const a = out[(chip + n - 1) % n], b = out[chip], c = out[(chip + 1) % n];
    s += tri(a, b, c, css(mix(base(b[0]), WHITE, 0.35)));
    s += `<polyline points="${P([a, b, c])}" fill="none" stroke="#1a1410" stroke-width="2" stroke-linejoin="round"/>`;
  }
  // rim
  s += `<polygon points="${P(out)}" fill="none" stroke="${c2 ? '#ffd86a' : css(mix(base(0), BLACK, 0.55))}" stroke-width="${c2 ? 3.2 : 2.2}" stroke-linejoin="round"/>`;
  if (c2) { const ys = out.map((p) => p[1]); s += `<line x1="0" y1="${Math.min(...ys) + 2}" x2="0" y2="${Math.max(...ys) - 2}" stroke="#ffd86a" stroke-width="2.2"/>`; }
  // glint on the table
  if (t >= 2) s += `<polygon points="${P([[tab[0][0] - 9, tab[0][1] + 6], [tab[0][0] - 2, tab[0][1] + 3], [tab[0][0] - 12, tab[0][1] + 16]])}" fill="#fff" opacity="${t >= 4 ? 0.95 : 0.6}"/>`;
  // cracks
  for (const d of CRACKS[t - 1] || []) {
    s += `<path d="${d}" fill="none" stroke="#120c08" stroke-width="${t === 3 ? 1.4 : 2.2}" stroke-linecap="round" stroke-linejoin="round" opacity="${t === 3 ? 0.65 : 0.9}"/>`;
    s += `<path d="${d}" fill="none" stroke="#fff" stroke-width="0.8" stroke-linecap="round" opacity="0.35" transform="translate(1.2,0.8)"/>`;
  }
  return s;
}

// halo: one half of a flat ring floating over the stone, soft by stacking strokes
const halo = (col, d) => [7, 4, 1.6].map((g, i) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${3 + g * 2}" stroke-linecap="round" opacity="${[0.14, 0.25, 0.95][i]}"/>`).join('');
const ring = (r, col) => [5, 2.5, 0.8].map((g, i) => `<circle cx="0" cy="4" r="${r}" fill="none" stroke="${col}" stroke-width="${2 + g * 2}" opacity="${[0.12, 0.22, 0.85][i]}"/>`).join('');
function rays(n, r0, r1, col, op) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / n, w = (Math.PI / n) * 0.38;
    const p = (ang, r) => [Math.cos(ang) * r, Math.sin(ang) * r + 4];
    s += `<polygon points="${P([p(a - w, r0), p(a, r1 * (i % 2 ? 0.82 : 1)), p(a + w, r0)])}" fill="${col}" opacity="${op}"/>`;
  }
  return s;
}
const star = (x, y, r, col = '#fff') => `<polygon points="${P([[x, y - r], [x + r * 0.22, y - r * 0.22], [x + r, y], [x + r * 0.22, y + r * 0.22], [x, y + r], [x - r * 0.22, y + r * 0.22], [x - r, y], [x - r * 0.22, y - r * 0.22]])}" fill="${col}"/>`;

const cache = new Map();
// SVG markup for a gem item ({ gem, gem2?, t }); `cls` goes on the <svg>
export function gemSvg(g, cls = '') {
  const key = `${g.gem}|${g.gem2 || ''}|${g.t}|${cls}`;
  let s = cache.get(key);
  if (s) return s;
  const t = Math.max(1, Math.min(6, g.t || 1));
  const c1 = hex(GEMS[g.gem]?.css || '#ffffff'), c2 = g.gem2 ? hex(GEMS[g.gem2].css) : null;
  const cut = CUT[g.gem] || CUT.ruby;
  let back = '', front = '', hfront = '';
  if (t >= 4) {
    // a soft radiance disc, then rays (V, VI), a full ring (VI) and the halo floating over the stone
    back += [40, 32, 24].map((r, i) => `<circle cx="0" cy="4" r="${r}" fill="${t >= 6 ? '#ffe9a8' : t >= 5 ? '#d8f8ff' : '#fff4d8'}" opacity="${[0.1, 0.12, 0.16][i]}"/>`).join('');
    if (t >= 5) back += rays(t >= 6 ? 16 : 12, 22, t >= 6 ? 66 : 58, t >= 6 ? '#ffd860' : '#c8f4ff', t >= 6 ? 0.8 : 0.65);
    if (t >= 6) back += ring(46, '#ffd860');
    const hc = t >= 6 ? '#ffd860' : t >= 5 ? '#e4fbff' : '#fff1b8';
    // the halo: the back half behind the stone, the front half over it
    back += halo(hc, 'M-27,-38 A27,8 0 0 1 27,-38');
    hfront += halo(hc, 'M-27,-38 A27,8 0 0 0 27,-38');
    front += star(-30, -14, t >= 6 ? 8 : 6);
    if (t >= 6) front += star(31, 20, 7, '#ffe9a8') + star(30, -22, 5);
  }
  const body = t >= 4 ? `<g transform="translate(0,7) scale(0.84)">${stone(cut, c1, c2, t)}</g>` : stone(cut, c1, c2, t);
  // one view box for every tier, so the stone keeps its size; halo and rays spill over (overflow visible)
  s = `<svg class="gemsvg t${t}${g.gem2 ? ' leg' : ''} ${cls}" viewBox="-50 -50 100 100" overflow="visible" aria-hidden="true">${back}${body}${hfront}${front}</svg>`;
  cache.set(key, s);
  return s;
}
