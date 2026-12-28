// Seraphfall — the loading intro (docs/adr/0145-the-loading-intro.md).
// "Tidesson Communications presents" bursts, then SERAPHFALL lands letter by letter and bursts too, and the title screen
// stands behind the flash. It plays over #loading while the game loads; the bar there belongs to the loader.
//
// The top half draws: draw(t) is a pure function of the time in seconds, with no state between frames. The music is the
// clock, so picture and drums can't drift apart, a dropped frame costs nothing (the game loads behind it), and any moment
// can be drawn on its own for a test picture. From boom2 on the canvas turns transparent.
// The bottom half runs it: when it plays, the first press that sound needs, and skipping. It imports nothing, so it is there
// long before the game is.

// when things happen in music/intro.mp3 ("Iron Fanfare", 112 BPM), in seconds
export const CUES = { boom1: 4.357, letters: [6.5, 7.036, 7.571, 8.107, 8.643, 9.179, 9.714, 10.25, 10.786, 11.321], full: 12.93, boom2: 17.216, end: 19.8 };
const W = 1920, H = 1080;
const STUDIO = [0, 0, 1130, 460]; // in the sheet: the golden lettering, then S E R A P H F A L L as [x, y, w, h, x in logo, y in logo]
const LETTERS = [[0, 470, 218, 386, 14, 147], [222, 470, 123, 220, 212, 231], [349, 470, 164, 260, 334, 235], [517, 470, 138, 255, 446, 194], [659, 470, 126, 312, 564, 233], [789, 470, 159, 263, 674, 195], [952, 470, 122, 316, 816, 229], [1078, 470, 144, 255, 895, 194], [0, 860, 104, 229, 1030, 228], [108, 860, 156, 389, 1110, 144]];
const LOGO = { x: 10, y: 140, w: 1260, h: 400, k: 1.32, cx: W / 2, cy: 510 };
const GOLD = { x: W / 2, y: 440, k: 1.14 };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (a, b, t) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, x) => a + (b - a) * x;
const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

function tinted(src, color) {
  const c = cv(src.width, src.height), g = c.getContext('2d');
  g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
// a soft halo without ctx.filter (Safari has none): shrink it, then let the browser smooth it back up
function halo(src, color, pad = 90, by = 14) {
  const c = cv((src.width + pad * 2) / by, (src.height + pad * 2) / by), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const t = tinted(src, color);
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 1], [-2, 1], [2, -1], [-2, -1]]) {
    g.globalAlpha = 0.3; g.drawImage(t, pad / by + dx, pad / by + dy, src.width / by, src.height / by);
  }
  return { c, pad };
}
function glowDot(r, stops) {
  const c = cv(r * 2, r * 2), g = c.getContext('2d'), a = g.createRadialGradient(r, r, 0, r, r, r);
  stops.forEach(([p, col]) => a.addColorStop(p, col)); g.fillStyle = a; g.fillRect(0, 0, r * 2, r * 2); return c;
}
function smoke(seed) { // tiles sideways
  const c = cv(1024, 512), g = c.getContext('2d'), R = rng(seed);
  const dot = glowDot(64, [[0, 'rgba(255,255,255,.30)'], [0.5, 'rgba(255,255,255,.11)'], [1, 'rgba(255,255,255,0)']]);
  for (let i = 0; i < 260; i++) {
    const x = R() * 1024, y = 256 + (R() + R() + R() - 1.5) * 230, r = 30 + R() * 120;
    g.globalAlpha = 0.16 + R() * 0.3;
    for (const o of [-1024, 0, 1024]) g.drawImage(dot, x - r + o, y - r * 0.6, r * 2, r * 1.2);
  }
  return c;
}
// break a picture into triangles of a jittered grid; each knows where it sits and how it will fly
function shatter(src, cols, rows, seed, power) {
  const R = rng(seed), w = src.width, h = src.height, P = [], out = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const edge = (i % cols === 0 ? 0 : 1), edgeY = (j % rows === 0 ? 0 : 1);
    P.push([(i + (R() - 0.5) * 0.8 * edge) * w / cols, (j + (R() - 0.5) * 0.8 * edgeY) * h / rows]);
  }
  const data = src.getContext('2d').getImageData(0, 0, w, h).data;
  const solid = (T) => { // is there any lettering in this triangle?
    for (let a = 0.06; a < 1; a += 0.11) for (let b = 0.06; a + b < 1; b += 0.11) {
      const x = T[0][0] + (T[1][0] - T[0][0]) * a + (T[2][0] - T[0][0]) * b, y = T[0][1] + (T[1][1] - T[0][1]) * a + (T[2][1] - T[0][1]) * b;
      if (data[((y | 0) * w + (x | 0)) * 4 + 3] > 60) return true;
    }
    return false;
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = P[j * (cols + 1) + i], b = P[j * (cols + 1) + i + 1], c = P[(j + 1) * (cols + 1) + i], d = P[(j + 1) * (cols + 1) + i + 1];
    for (const T of (R() < 0.5 ? [[a, b, c], [b, d, c]] : [[a, b, d], [a, d, c]])) {
      if (!solid(T)) continue;
      const cx = (T[0][0] + T[1][0] + T[2][0]) / 3, cy = (T[0][1] + T[1][1] + T[2][1]) / 3;
      const x0 = Math.floor(Math.min(...T.map((p) => p[0]))) - 1, x1 = Math.ceil(Math.max(...T.map((p) => p[0]))) + 1;
      const y0 = Math.floor(Math.min(...T.map((p) => p[1]))) - 1, y1 = Math.ceil(Math.max(...T.map((p) => p[1]))) + 1;
      const s = cv(x1 - x0, y1 - y0), g = s.getContext('2d');
      g.beginPath(); T.forEach((p) => { const l = Math.hypot(p[0] - cx, p[1] - cy) || 1, k = 1 + 0.8 / l; g.lineTo(cx + (p[0] - cx) * k - x0, cy + (p[1] - cy) * k - y0); });
      g.closePath(); g.clip(); g.drawImage(src, -x0, -y0);
      const dx = (cx - w / 2) / (w / 2), dy = (cy - h / 2) / (h / 2), n = 0.55 + R() * 0.9;
      out.push({ s, hot: tinted(s, '#ffb050'), x: cx, y: cy, ox: x0 - cx, oy: y0 - cy,
        vx: (dx * 1500 + (R() - 0.5) * 900) * n * power, vy: (dy * 620 + (R() - 0.5) * 900 - 160) * n * power,
        vz: (R() * R() * 1500 - 220) * power, r: (R() - 0.5) * 13, f: 2 + R() * 9, ph: R() * 6.28, life: 1.1 + R() * 1.1 });
    }
  }
  return out;
}

export function createIntro({ canvas, sheet, cues, calm = matchMedia('(prefers-reduced-motion:reduce)').matches }) {
  const ctx = canvas.getContext('2d');
  const gold = cv(STUDIO[2], STUDIO[3]); gold.getContext('2d').drawImage(sheet, ...STUDIO, 0, 0, STUDIO[2], STUDIO[3]);
  const logo = cv(LOGO.w, LOGO.h);
  const glyphs = LETTERS.map(([x, y, w, h, lx, ly]) => {
    const c = cv(w, h); c.getContext('2d').drawImage(sheet, x, y, w, h, 0, 0, w, h);
    logo.getContext('2d').drawImage(c, lx - LOGO.x, ly - LOGO.y);
    return { c, hot: tinted(c, '#ffd9a0'), halo: halo(c, '#ff6a1a'), w, h, x: LOGO.cx + (lx - LOGO.x + w / 2 - LOGO.w / 2) * LOGO.k, y: LOGO.cy + (ly - LOGO.y + h / 2 - LOGO.h / 2) * LOGO.k };
  });
  const goldHalo = halo(gold, '#ff9a2a'), logoHalo = halo(logo, '#ff5a14');
  const goldBits = shatter(gold, 24, 10, 7, 1), logoBits = shatter(logo, 28, 11, 21, 1.25);
  const band = cv(gold.width, gold.height), bandG = band.getContext('2d');
  const fog = tinted(smoke(3), '#c9793a'), fogRed = tinted(smoke(9), '#8a2414');
  const ember = glowDot(16, [[0, 'rgba(255,240,200,1)'], [0.25, 'rgba(255,170,70,.9)'], [0.6, 'rgba(255,80,20,.25)'], [1, 'rgba(255,60,10,0)']]);
  const flare = glowDot(256, [[0, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,214,140,.85)'], [0.5, 'rgba(255,120,40,.3)'], [1, 'rgba(255,70,10,0)']]);
  const R = rng(99);
  const drift = Array.from({ length: 90 }, () => ({ x: R() * W, y: R() * H, v: 30 + R() * 110, s: 2 + R() * 5, w: R() * 6.28, d: 0.4 + R() * 1.3 }));
  const burst = (n, p) => Array.from({ length: n }, () => { const a = R() * 6.28, v = (200 + R() * R() * 2300) * p; return { a, vx: Math.cos(a) * v * 1.35, vy: Math.sin(a) * v * 0.8 - 120, s: 3 + R() * 9, life: 0.7 + R() * 1.7, x: (R() - 0.5) * 1300, y: (R() - 0.5) * 300 }; });
  const fire1 = burst(170, 1), fire2 = burst(240, 1.2);
  const chips = glyphs.map(() => Array.from({ length: 16 }, () => { const a = -Math.PI * R(), v = 160 + R() * 620; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 2.5 + R() * 5, life: 0.35 + R() * 0.6, x: (R() - 0.5) * 0.9 }; }));
  const C = cues, letters = C.letters;
  const presentsAt = Math.max(1.3, C.boom1 * 0.42);

  const at = (img, x, y, k, a = 1, r = 0) => { if (a <= 0.004) return; ctx.globalAlpha = Math.min(1, a); ctx.save(); ctx.translate(x, y); if (r) ctx.rotate(r); ctx.scale(k, k); ctx.drawImage(img, -img.width / 2, -img.height / 2); ctx.restore(); };
  const aura = (h, src, x, y, k, a) => { if (a <= 0.004) return; const w = (src.width + h.pad * 2) * k, hh = (src.height + h.pad * 2) * k; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(h.c, x - w / 2, y - hh / 2, w, hh); };
  const mode = (m) => { ctx.globalCompositeOperation = m; };

  function layer(img, t, speed, y, h, a) { // one drifting plane of smoke
    if (a <= 0) return;
    const p = (img.pattern ||= ctx.createPattern(img, 'repeat-x')); // one fill, so no seam between the tiles
    p.setTransform(new DOMMatrix([h / img.height, 0, 0, h / img.height, -t * speed, 0]));
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, y); ctx.fillStyle = p; ctx.fillRect(-W, 0, W * 3, h); ctx.restore();
  }
  function hellfire(t, a, lit) {
    const g = ctx.createRadialGradient(W / 2, H * 1.15, 60, W / 2, H * 1.05, 1350); g.addColorStop(0, '#c23f0c'); g.addColorStop(0.35, '#4a1409'); g.addColorStop(1, 'rgba(8,3,6,0)');
    ctx.globalAlpha = a * clamp(lit); ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
    layer(fogRed, t, -18, 60, 1000, 0.5 * a); layer(fogRed, t, 46, 420, 1100, 0.55 * a);
  }
  function floating(t, a) { // embers on their way up
    mode('lighter');
    for (const p of drift) {
      const y = H + 40 - ((H - p.y + t * p.v) % (H + 80)), x = p.x + Math.sin(t * p.d + p.w) * 40;
      ctx.globalAlpha = a * (0.45 + 0.55 * Math.sin(t * 3 * p.d + p.w) ** 2); ctx.drawImage(ember, x - p.s, y - p.s, p.s * 2, p.s * 2);
    }
    mode('source-over');
  }
  function searchlight(x, ang, spread, a) {
    ctx.save(); ctx.translate(x, H + 90); ctx.rotate(ang); ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(0, 0, 0, -1500); g.addColorStop(0, 'rgba(255,224,160,.4)'); g.addColorStop(0.5, 'rgba(255,190,110,.11)'); g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g;
    for (const k of [1, 0.86, 0.72, 0.58, 0.44, 0.3, 0.16]) { ctx.beginPath(); ctx.moveTo(-14 * k, 0); ctx.lineTo(-spread * k, -1500); ctx.lineTo(spread * k, -1500); ctx.lineTo(14 * k, 0); ctx.fill(); }
    ctx.restore();
  }
  function fly(bits, a, k, cx, cy, w, h) {
    const e = (1 - Math.exp(-2.1 * a)) / 2.1, F = 900;
    for (const b of bits) {
      const al = 1 - ease(b.life * 0.55, b.life, a); if (al <= 0) continue;
      const z = b.vz * e; if (z > F * 0.86) continue;
      const p = F / (F - z), x = cx + ((b.x - w / 2) * k + b.vx * e) * p, y = cy + ((b.y - h / 2) * k + b.vy * e + 330 * a * a) * p;
      if (x < -500 || x > W + 500 || y < -500 || y > H + 500) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(b.r * e); ctx.scale(k * p * Math.cos(b.f * e), k * p); // flips like a coin
      ctx.globalAlpha = al; ctx.drawImage(b.s, b.ox, b.oy);
      const heat = Math.exp(-a * 3.2); if (heat > 0.05) { ctx.globalAlpha = al * heat; ctx.drawImage(b.hot, b.ox, b.oy); }
      ctx.restore();
    }
  }
  function sparks(list, a, cx, cy) {
    mode('lighter');
    const e = (1 - Math.exp(-2.6 * a)) / 2.6;
    for (const p of list) {
      if (a > p.life) continue;
      const x = cx + p.x + p.vx * e, y = cy + p.y + p.vy * e + 200 * a * a, vx = p.vx * Math.exp(-2.6 * a), vy = p.vy * Math.exp(-2.6 * a) + 400 * a;
      const st = 1 + Math.hypot(vx, vy) / 190;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(vy, vx)); ctx.globalAlpha = 1 - (a / p.life) ** 2; ctx.drawImage(ember, -p.s * st * 1.5, -p.s, p.s * st * 2.4, p.s * 2); ctx.restore();
    }
    mode('source-over');
  }
  function boom(a, cy, big) { // flash, fireball, shock ring
    if (a < 0 || a > 1.6) return;
    mode('lighter');
    const s = lerp(500, 2700 * big, 1 - Math.exp(-a * 5)); ctx.globalAlpha = Math.exp(-a * 3.4); ctx.drawImage(flare, W / 2 - s, cy - s * 0.62, s * 2, s * 1.24);
    ctx.globalAlpha = Math.exp(-a * 7) * 0.8; ctx.lineWidth = 34 * Math.exp(-a * 2.4); ctx.strokeStyle = '#ffcf8a';
    ctx.beginPath(); ctx.ellipse(W / 2, cy, 260 + a * 2300 * big, 90 + a * 900 * big, 0, 0, 6.29); ctx.stroke();
    mode('source-over');
  }

  function draw(t) {
    const cw = canvas.width, ch = canvas.height, fit = Math.min(cw / W, ch / H);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; mode('source-over'); ctx.clearRect(0, 0, cw, ch);
    const a1 = t - C.boom1, a2 = t - C.boom2, full = t - C.full;
    const veil = a2 < 0 ? 1 : 1 - ease(0.02, 0.55, a2); // the night behind the letters, gone once the title is there
    ctx.globalAlpha = veil; ctx.fillStyle = '#060305'; ctx.fillRect(0, 0, cw, ch); ctx.globalAlpha = 1;

    // the camera: a slow push in, and a kick on every blow
    let kick = 0; const hit = (at0, p, d) => { const a = t - at0; if (a >= 0) kick += p * Math.exp(-a * d); };
    hit(C.boom1, 34, 3.4); letters.forEach((l, i) => hit(l, 9 + i * 0.9, 9)); hit(C.full, 20, 4); hit(C.boom2, 46, 3.2);
    if (calm) kick = 0;
    const push = a1 < 0 ? 1 + 0.012 * t : 1 + 0.009 * (t - letters[0] + 1);
    const z = fit * push * (1 + kick * 0.0009);
    ctx.setTransform(z, 0, 0, z, cw / 2 + Math.sin(t * 71) * kick * fit, ch / 2 + Math.sin(t * 57 + 1) * kick * fit); ctx.translate(-W / 2, -H / 2);

    // ---- behind the letters
    const dusk = ease(0, 0.7, t) * (1 - ease(-0.05, 0.25, a1)), hell = ease(0.05, 1.4, a1) * veil;
    if (dusk > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a0610'); g.addColorStop(0.55, '#24120f'); g.addColorStop(1, '#7a3c12');
      ctx.globalAlpha = dusk; ctx.fillStyle = g; ctx.fillRect(-W, -H, W * 3, H * 3);
      layer(fog, t, 22, 180, 900, 0.32 * dusk);
      mode('lighter');
      [[200, 0.42, 0.55, 0], [620, 0.2, 0.7, 1.9], [1300, -0.2, 0.62, 3.6], [1720, -0.42, 0.5, 5.1]].forEach(([x, base, sp, ph]) => searchlight(x, base + Math.sin(t * sp + ph) * 0.34, 135, 0.42 * dusk));
      mode('source-over');
      layer(fog, t, 60, 560, 760, 0.38 * dusk);
    }
    if (hell > 0) {
      const lit = 0.55 + 0.45 * ease(letters[0], C.full, t) + 0.5 * Math.exp(-Math.max(0, full) * 1.6) * (full >= 0);
      hellfire(t, hell, lit);
    }
    if (dusk > 0 || hell > 0) {
      floating(t, dusk * 0.35 + hell * 0.9);
    }

    // ---- Tidesson Communications presents
    if (a1 < 0) {
      const inn = ease(0.12, 0.95, t), k = GOLD.k * lerp(1.35, 1, 1 - (1 - inn) ** 2), heat = ease(C.boom1 - 0.55, C.boom1, t);
      mode('lighter'); aura(goldHalo, gold, GOLD.x, GOLD.y, k, inn * (0.4 + heat * 0.6)); mode('source-over');
      at(gold, GOLD.x, GOLD.y, k, inn);
      const gl = ease(0.9, 2.3, t); // light runs across the metal
      if (gl > 0 && gl < 1) {
        const x = lerp(-300, gold.width + 300, gl), g = bandG.createLinearGradient(x - 170, 0, x + 170, 120); g.addColorStop(0, 'rgba(255,245,215,0)'); g.addColorStop(0.5, 'rgba(255,248,225,.95)'); g.addColorStop(1, 'rgba(255,245,215,0)');
        bandG.globalCompositeOperation = 'copy'; bandG.fillStyle = g; bandG.fillRect(0, 0, band.width, band.height); bandG.globalCompositeOperation = 'destination-in'; bandG.drawImage(gold, 0, 0);
        mode('lighter'); at(band, GOLD.x, GOLD.y, k, 0.85); mode('source-over');
      }
      const pr = ease(presentsAt, presentsAt + 0.6, t);
      if (pr > 0) {
        ctx.globalAlpha = pr; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe2a6'; ctx.shadowColor = '#000'; ctx.shadowBlur = 18;
        ctx.font = '600 62px Cinzel, Georgia, serif'; if ('letterSpacing' in ctx) ctx.letterSpacing = lerp(34, 16, pr) + 'px';
        ctx.fillText('presents', W / 2 + 8, 835); ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }
    } else if (a1 < 2.4) { boom(a1, GOLD.y, 1); fly(goldBits, a1, GOLD.k, GOLD.x, GOLD.y, gold.width, gold.height); sparks(fire1, a1, W / 2, GOLD.y); }

    // ---- S E R A P H F A L L
    if (t > letters[0] - 0.2 && a2 < 0) {
      const swell = full >= 0 ? Math.exp(-full * 1.5) : 0, brew = ease(C.boom2 - 1.1, C.boom2, t);
      mode('lighter'); aura(logoHalo, logo, LOGO.cx, LOGO.cy, LOGO.k, full >= 0 ? 0.3 + swell * 0.7 + brew * 0.7 : 0); mode('source-over');
      glyphs.forEach((g, i) => {
        const a = t - letters[i], near = clamp((a + 0.17) / 0.17); if (near <= 0) return;
        const k = LOGO.k * (a < 0 ? lerp(3.4, 1, near * near) : 1 + 0.07 * Math.exp(-a * 9) * Math.cos(a * 34));
        const x = lerp(lerp(g.x, W / 2, -0.35), g.x, near), hot = a < 0 ? near : Math.exp(-a * 3.2);
        mode('lighter'); aura(g.halo, g.c, x, g.y, k, a < 0 ? near * 0.4 : Math.exp(-a * 2.2)); mode('source-over');
        at(g.c, x, g.y, k, near); at(g.hot, x, g.y, k, hot * 0.85);
        if (a >= 0 && a < 1) sparks(chips[i].map((c) => ({ ...c, x: c.x * g.w * LOGO.k, y: g.h * 0.32 * LOGO.k })), a, g.x, g.y);
      });
      mode('lighter');
      if (full >= 0) { at(logo, LOGO.cx, LOGO.cy, LOGO.k, swell * 0.7); const s = 1500; ctx.globalAlpha = swell * 0.55; ctx.drawImage(flare, W / 2 - s, LOGO.cy - s * 0.4, s * 2, s * 0.8); }
      at(logo, LOGO.cx, LOGO.cy, LOGO.k * (1 + brew * 0.02), brew * 0.8); mode('source-over');
    }
    if (a2 >= 0) { boom(a2, LOGO.cy, 1.25); fly(logoBits, a2, LOGO.k, LOGO.cx, LOGO.cy, logo.width, logo.height); sparks(fire2, a2, W / 2, LOGO.cy); }

    // ---- the two flashes over everything (half as bright for people who asked their system for less motion)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const fl = (a, p) => (a < 0 ? 0 : p * Math.exp(-a * 7.5)), f = Math.max(fl(a1, 0.95), fl(a2, 1)) * (calm ? 0.35 : 1);
    if (f > 0.01) { ctx.globalAlpha = f; ctx.fillStyle = '#fff1d6'; ctx.fillRect(0, 0, cw, ch); }
    ctx.globalAlpha = 1;
  }
  // the picture behind "Press any key": the embers of the second half, before anything has happened
  function gate() {
    const cw = canvas.width, ch = canvas.height, z = Math.max(cw / W, ch / H), t = performance.now() / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; mode('source-over'); ctx.fillStyle = '#060305'; ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(z, 0, 0, z, (cw - W * z) / 2, (ch - H * z) / 2); hellfire(t, 0.75, 0.6); floating(t, 0.6); ctx.globalAlpha = 1;
  }
  return { draw, gate };
}

// ---------------------------------------------------------------- running it
const PLAY = { wait: 7000, song: 1.35, rise: 1.2, loud: 1.7 }; // ms for the files to arrive; the title song starts `song` s after the burst and rises over `rise` s; loudness against the songs
const $ = (id) => document.getElementById(id);
const stored = (box, k) => { try { return window[box].getItem(k); } catch (e) { return null; } };

// A reload in the middle of a run, a trial or the Lab goes straight back there; the test browser only sees it when it asks
function wanted() {
  const q = new URLSearchParams(location.search), ask = q.get('intro');
  if (ask) return ask !== 'off';
  return !navigator.webdriver && !q.has('lab') && !stored('sessionStorage', 'seraphfall.live') && stored('sessionStorage', 'seraphfall.trial.live') !== '1';
}
const vol = () => { try { return JSON.parse(stored('localStorage', 'seraphfall.vol') || '{}').music ?? 0.35; } catch (e) { return 0.35; } };
const pads = () => { try { return [...navigator.getGamepads()].filter((p) => p && p.connected).some((p) => p.buttons.some((b) => b.pressed)); } catch (e) { return false; } };

// window.__intro: `finished` (main.js waits for it before the title), `songAt` (when the title song
// may start, as performance.now(); 0 after a skip), `sound` (the player has allowed sound), end() (stop now)
function run() {
  let done, ended = false, phase = 'files', ac = null, src = null, gain = null, film = null, seen = null, box, cvs, raf = 0, held = false, begun = 0, t0 = 0, silent = false, opened = false;
  const me = window.__intro = { finished: new Promise((r) => { done = r; }), songAt: 0, rise: PLAY.rise, sound: false, phase: () => phase, end: () => end(true) };
  const open = () => { if (!opened) { opened = true; done(); } };
  const listen = (on) => { for (const ev of ['keydown', 'pointerdown', 'pointerup', 'click']) window[on ? 'addEventListener' : 'removeEventListener'](ev, press, true); };
  const now = () => (silent ? (performance.now() - t0) / 1000 : ac.currentTime - t0 - (ac.outputLatency || 0));

  function end(cut) {
    if (ended) return; ended = true; phase = 'over'; listen(false); cancelAnimationFrame(raf); seen?.disconnect(); document.removeEventListener('visibilitychange', hide);
    if (cut && gain) { gain.gain.cancelScheduledValues(ac.currentTime); gain.gain.setTargetAtTime(0, ac.currentTime, 0.12); }
    if (ac) setTimeout(() => ac.close().catch(() => {}), cut ? 700 : 100);
    if (box) { box.style.transition = 'opacity .3s'; box.style.opacity = 0; box.style.pointerEvents = 'none'; setTimeout(() => box.remove(), 320); }
    // the press that skipped must not also pick "Continue" on the title
    const from = performance.now(), free = () => { if (!pads() || performance.now() - from > 900) open(); else setTimeout(free, 30); };
    if (cut) free(); else open();
  }
  function size() {
    const small = matchMedia('(pointer:coarse)').matches ? 1280 : 1920, w = Math.max(1, box.clientWidth), h = Math.max(1, box.clientHeight), k = Math.min(devicePixelRatio || 1, small / w); // its own size: on a phone held upright the stage may lie sideways
    const cw = Math.round(w * k), ch = Math.round(h * k); if (cvs.width !== cw || cvs.height !== ch) { cvs.width = cw; cvs.height = ch; }
  }
  const hide = () => { if (ac && phase === 'film' && !silent) (document.hidden ? ac.suspend() : ac.resume()).catch(() => {}); };
  const word = (html) => { box.querySelector('p').innerHTML = html; };

  function play() {
    if (phase !== 'gate') return; phase = 'film'; begun = performance.now(); word('');
    silent = !ac || ac.state !== 'running';
    if (silent) t0 = performance.now() + 100;
    else {
      me.sound = true; t0 = ac.currentTime + 0.1;
      gain = ac.createGain(); gain.gain.value = Math.min(1, vol() * PLAY.loud); gain.connect(ac.destination);
      src = ac.createBufferSource(); src.buffer = film.song; src.connect(gain); src.start(t0);
    }
    frame();
  }
  function frame() {
    if (ended) return;
    raf = requestAnimationFrame(frame);
    if ($('loading')?.classList.contains('failed')) { end(true); return; } // the start failed: it says so underneath
    const down = pads(); if (down && !held && performance.now() - begun > 400) { held = down; if (!opened) { end(true); return; } } held = down;
    const t = Math.max(0, now());
    film.draw(t);
    if (t >= CUES.boom2 && !opened) { me.songAt = performance.now() + PLAY.song * 1000; box.style.pointerEvents = 'none'; listen(false); open(); }
    if (t >= CUES.end) end(false);
  }
  // sound needs a click or a key; a controller doesn't count for the browser, so say so before going on without. (In a frame, on itch.io or as an artifact, keys only arrive after a click)
  async function gate(byPad) {
    if (phase !== 'gate') return;
    if (ac) { const up = ac.resume().catch(() => {}); await Promise.race([up, new Promise((r) => setTimeout(r, 250))]); }
    if (ac && ac.state !== 'running' && byPad && !gate.told) { gate.told = true; word('One key or click switches the sound on<small>Press the button again to go on without it</small>'); return; }
    play();
  }
  function press(e) {
    if (e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Shift|Control|Alt|Meta|Tab)$/.test(e.key))) return;
    if ($('loading')?.classList.contains('failed')) return;
    e.stopImmediatePropagation(); // the menus behind must not hear it
    if (e.type === 'keydown') { e.preventDefault(); if (e.repeat) return; }
    if (phase === 'gate' && e.type !== 'pointerdown') gate(false); // a finger only counts once it is lifted
    else if (phase === 'film' && !opened && performance.now() - begun > 400 && (e.type === 'keydown' || e.type === 'pointerdown')) end(true);
  }
  function waitPad() { // the gate, for a controller
    if (phase !== 'gate') return;
    if ($('loading')?.classList.contains('failed')) { end(true); return; }
    const down = pads(); if (down && !held) gate(true); held = down;
    film.gate(); requestAnimationFrame(waitPad);
  }

  (async () => {
    const quiet = stored('localStorage', 'seraphfall.muted') === '1' || !(vol() > 0);
    if (!quiet) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    const get = (u) => fetch(u, { priority: 'high' }).then((r) => { if (!r.ok) throw Error(u); return r; });
    const pic = new Image(); pic.src = 'assets/intro.webp';
    const back = new Image(); back.src = innerWidth <= 900 ? 'assets/title-small.webp' : 'assets/title.webp'; // it must stand behind the flash
    const files = Promise.all([pic.decode(), ac ? get('music/intro.mp3').then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)) : null,
      Promise.race([document.fonts.load('600 62px Cinzel'), new Promise((r) => setTimeout(r, 2000))]).catch(() => {})]);
    const got = await Promise.race([files, new Promise((r) => setTimeout(r, PLAY.wait))]);
    if (ended) return;
    if (!got) { end(true); return; } // a slow line: the bar alone is the better company
    box = document.createElement('div'); box.id = 'intro';
    box.innerHTML = '<canvas></canvas><p></p>'; cvs = box.firstChild; document.body.appendChild(box); size();
    film = createIntro({ canvas: cvs, sheet: pic, cues: CUES }); film.song = got[1]; me.draw = film.draw;
    seen = new ResizeObserver(size); seen.observe(box); document.addEventListener('visibilitychange', hide); listen(true);
    phase = 'gate'; held = pads();
    if (!ac || ac.state === 'running') { play(); return; }
    word(matchMedia('(pointer:coarse)').matches ? 'Tap to begin' : 'Click or press any key');
    waitPad();
  })().catch((e) => { console.warn('intro:', e); end(true); });
}
if (typeof window !== 'undefined' && wanted()) run();
