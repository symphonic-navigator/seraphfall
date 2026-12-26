// What looks back out of the dark (opening.js, ADR 0120). The quotation stands on a black screen with a few cold stars.
// Two of them stand a little too close together. They come nearer, and they are not stars. In the last heartbeats every
// other star opens too; with the heart they all close at once.
// Drawn on one 2D canvas over the black, everything as a function of the scene's second, so it can be jumped and held.
export const WATCH = {
  stars: [1.7, 2.6],              // the stars come out: start, length
  wake: [3.6, 6.2],               // the pair stops being two stars
  blink: 9.75,                    // it blinks, once, together
  open: [10.35, 0.55],            // every other star turns out to be one of them
  shut: 11.32,                    // the heart stops: all of them close
  end: 11.5,
};
// the heart of sfx/archonDark.mp3: calm until 6 s, faster until it stops at 11
const BEATS = []; for (let t = 0.4; t < 11; t += 1.35 - 0.8 * Math.max(0, Math.min(1, (t - 6) / 5))) BEATS.push(t);
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
const beat = (t) => { let k = 0; for (const b of BEATS) if (t >= b) k = Math.exp(-(t - b) * 5); return k; };

// fixed places in units of the picture's width, from its middle: the band of the quotation stays free
const STARS = [
  [-0.41, -0.17, 0.9], [-0.29, -0.215, 0.6], [-0.33, 0.15, 1], [-0.175, 0.205, 0.55], [0.145, 0.16, 0.7], [0.375, 0.215, 0.6],
  [0.43, -0.085, 0.75], [0.255, -0.205, 0.95], [-0.455, 0.075, 0.5], [0.335, 0.11, 1.1], [-0.215, -0.125, 0.5], [0.475, 0.16, 0.5],
];
const DUST = Array.from({ length: 34 }, (_, i) => { const r = (n) => { const s = Math.sin(i * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); }; return [r(1) - 0.5, (r(2) - 0.5) * 0.56, 0.25 + r(3) * 0.4, r(4) * 6.28]; });
const PAIR = { x: 0.012, y: -0.148 };

let cv = null, cx = null, glow = null, iris = null;
function sprite(size, f) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), h = size / 2;
  f(g, h); return c;
}
function prepare(el) {
  cv = el; cx = el.getContext('2d');
  glow ??= {
    cold: sprite(64, (g, h) => { const a = g.createRadialGradient(h, h, 0, h, h, h); a.addColorStop(0, 'rgba(225,235,255,1)'); a.addColorStop(0.12, 'rgba(170,190,235,.55)'); a.addColorStop(0.4, 'rgba(90,110,170,.1)'); a.addColorStop(1, 'rgba(40,50,90,0)'); g.fillStyle = a; g.fillRect(0, 0, 64, 64); }),
    hot: sprite(128, (g, h) => { const a = g.createRadialGradient(h, h, 0, h, h, h); a.addColorStop(0, 'rgba(255,90,30,.5)'); a.addColorStop(0.35, 'rgba(170,24,10,.2)'); a.addColorStop(1, 'rgba(60,0,0,0)'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); }),
  };
  iris ??= sprite(256, (g, h) => { // burning at the rim of the pupil, dying out towards its edge, with torn fibres
    const a = g.createRadialGradient(h, h, h * 0.2, h, h, h); a.addColorStop(0, '#ffe2a0'); a.addColorStop(0.22, '#ff8a2c'); a.addColorStop(0.6, '#a01c0c'); a.addColorStop(1, '#1c0204');
    g.fillStyle = a; g.beginPath(); g.arc(h, h, h, 0, 7); g.fill();
    for (let i = 0; i < 150; i++) { const w = i / 150 * 6.283, r = Math.sin(i * 12.9) * 0.5 + 0.5; g.strokeStyle = i % 3 ? `rgba(20,0,0,${0.2 + r * 0.45})` : `rgba(255,190,90,${0.1 + r * 0.25})`; g.lineWidth = 1 + r * 2.2; g.beginPath(); g.moveTo(h + Math.cos(w) * h * 0.24, h + Math.sin(w) * h * 0.24); g.lineTo(h + Math.cos(w + 0.05) * h * (0.6 + r * 0.38), h + Math.sin(w + 0.05) * h * (0.6 + r * 0.38)); g.stroke(); }
  });
}
// one eye: w its width, open how far the lids stand apart, side which way the outer corner rises, gx/gy where it looks
function eye(x, y, w, open, side, gx, gy, light) {
  if (open < 0.015) return;
  const h = w * 0.3 * open, tilt = -side * 0.16;
  cx.save(); cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = 0.55 * light * open; const G = w * 2.6; cx.drawImage(glow.hot, x - G / 2, y - G / 2, G, G); cx.restore();
  cx.save(); cx.translate(x, y); cx.rotate(tilt);
  cx.beginPath(); cx.moveTo(-w / 2, 0); cx.bezierCurveTo(-w * 0.2, -h * 1.55, w * 0.22, -h * 1.45, w / 2, 0); cx.bezierCurveTo(w * 0.2, h * 1.1, -w * 0.22, h * 1.15, -w / 2, 0); cx.closePath();
  cx.save(); cx.clip();
  cx.globalAlpha = light; cx.fillStyle = '#160506'; cx.fillRect(-w, -w, w * 2, w * 2);
  const r = w * 0.225, ix = gx * w * 0.1, iy = gy * w * 0.05;
  cx.drawImage(iris, ix - r, iy - r, r * 2, r * 2);
  cx.globalAlpha = 1; cx.fillStyle = '#000'; cx.beginPath(); cx.ellipse(ix, iy, r * 0.3, r * 0.42, 0, 0, 7); cx.fill();
  cx.globalAlpha = 0.75 * light; cx.fillStyle = '#ffe9cf'; cx.beginPath(); cx.arc(ix - r * 0.34, iy - r * 0.4, r * 0.1, 0, 7); cx.fill();
  const s = cx.createLinearGradient(0, -h * 1.3, 0, h * 0.6); s.addColorStop(0, 'rgba(0,0,0,.95)'); s.addColorStop(0.55, 'rgba(0,0,0,.1)'); s.addColorStop(1, 'rgba(0,0,0,.35)'); cx.globalAlpha = 1; cx.fillStyle = s; cx.fillRect(-w, -w, w * 2, w * 2); // the shadow of the lid
  cx.restore();
  cx.globalAlpha = 0.5 * light * open; cx.strokeStyle = '#5a1410'; cx.lineWidth = Math.max(0.6, w * 0.012); cx.stroke();
  cx.restore();
}
function star(x, y, r, a) { if (a < 0.01) return; cx.globalAlpha = Math.min(1, a); cx.drawImage(glow.cold, x - r, y - r, r * 2, r * 2); }

/** Draws the scene's second t into the canvas `el`. */
export function drawWatchers(el, t) {
  if (cv !== el) prepare(el);
  const on = t > WATCH.stars[0] && t < WATCH.end;
  if (!on) { if (el._drawn) { cx.clearRect(0, 0, el.width, el.height); el._drawn = false; } return; }
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(el.clientWidth * dpr), H = Math.round(el.clientHeight * dpr);
  if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
  el._drawn = true;
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.clearRect(0, 0, W, H);
  const out = (i) => sm((t - WATCH.stars[0] - (i * 0.37 % 1) * 1.6) / (WATCH.stars[1] - 1.6 + 0.6));
  const push = 1 + 0.05 * (t - 2) / 9, X = (x) => W / 2 + x * W * push, Y = (y) => H / 2 + y * W * push, u = W / 1000;
  const dying = 1 - sm((t - 6.5) / 3.2); // the far stars go out, unnoticed
  DUST.forEach(([x, y, s, ph], i) => star(X(x), Y(y), 3.4 * u * s, 0.5 * out(i) * dying * (0.75 + 0.25 * Math.sin(t * 1.3 + ph))));
  const shut = 1 - sm((t - WATCH.shut) / 0.09), b = beat(t);
  // the others: cold points until the last moment
  STARS.forEach(([x, y, s], i) => {
    const o = sm((t - WATCH.open[0] - (i * 0.618 % 1) * WATCH.open[1]) / 0.16) * shut, a = 0.85 * out(i + 5) * (0.8 + 0.2 * Math.sin(t * 1.7 + i * 2.1));
    star(X(x), Y(y), 6.5 * u * (0.6 + s * 0.5), a * (1 - o) * (t > WATCH.shut ? 0 : 1));
    eye(X(x), Y(y), (22 + 26 * s) * u, o, x < 0 ? -1 : 1, cl(0.5 - x * 2) * 2 - 1, y < 0 ? 0.9 : -0.9, 0.75 + 0.25 * b);
  });
  // the pair: it comes nearer, and it opens so slowly that nobody sees it begin
  const k = cl((t - WATCH.wake[0]) / WATCH.wake[1]), near = k * k * k, late = sm((t - 10.2) / 1);
  const w = (9 + 66 * near + 14 * late) * u, gap = (8.5 + 44 * near + 9 * late) * u;
  const bl = t < WATCH.blink ? 1 : Math.min(1, Math.abs(t - WATCH.blink - 0.13) / 0.13) || 0; // down and up in a quarter second
  const open = (0.16 + 0.6 * sm((k - 0.25) / 0.75) + 0.34 * late) * sm(k / 0.3) * sm(bl) * shut;
  const px = X(PAIR.x), py = Y(PAIR.y) - 6 * near * u;
  for (const side of [-1, 1]) {
    const x = px + side * gap;
    star(x, py, 8.5 * u, 0.95 * out(3) * (1 - sm(k / 0.5)));
    eye(x, py, w, open, side, -side * 0.12, 0.75 * sm(k * 1.4 - 0.4), (0.35 + 0.65 * sm(k * 1.3)) * (0.82 + 0.3 * b));
  }
  cx.globalAlpha = 1;
}
