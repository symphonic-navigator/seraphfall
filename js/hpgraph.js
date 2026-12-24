// Life graph (ADR 0063): a dev-mode balancing tool. A small chart in the bottom-right corner shows how the
// hero's life moved over the last seconds: falling stretches red, rising stretches green, the lowest point
// marked, plus the numbers a balancing pass needs (now, min, max, biggest drop, biggest single hit, damage
// taken, life gained). F8 shows and hides it (dev mode only); click the window label to zoom out, the reset
// button to start the statistics over. It reads G.player each frame on its own animation frame and needs no
// hooks in the game loop; time only runs while the game is in play, so pauses and menus leave gaps out.
import { G } from './state.js';
import { DEV } from './dev.js';

const KEY = 'seraphfall.hpgraph';
const WINDOWS = [15, 30, 60, 120, 300];  // seconds shown in the chart
const STEP = 0.1;                         // one bucket per 0.1 s of play
const KEEP = 600;                         // seconds of history kept (the longest window plus room)
const OFF_MODES = new Set(['title', 'slots', 'class', 'loading', 'win']); // stays up on the death screen to read

const S = {
  on: false, win: 1,
  t: 0,               // play time since reset
  buckets: [],        // {t, lo, hi, last, max}: lowest/highest/last life inside each 0.1 s step
  cur: null,          // bucket being filled
  prevHp: null, player: null, trial: null,
  // since reset
  taken: 0, gained: 0, bigHit: 0, minHp: Infinity, minPct: Infinity, minT: 0, deaths: 0, wasDead: false,
};

let el, cv, ctx, txt, winBtn;

function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); S.on = !!s.on; if (s.win >= 0 && s.win < WINDOWS.length) S.win = s.win; } catch (e) { /* storage unavailable */ }
}
function store() {
  try { localStorage.setItem(KEY, JSON.stringify({ on: S.on, win: S.win })); } catch (e) { /* storage unavailable */ }
}

export function resetHpGraph() {
  S.t = 0; S.buckets = []; S.cur = null; S.prevHp = null;
  S.taken = 0; S.gained = 0; S.bigHit = 0; S.minHp = Infinity; S.minPct = Infinity; S.minT = 0; S.deaths = 0; S.wasDead = false;
  if (S.on) draw();
}

export function hpGraphOn() { return S.on; }
export function setHpGraph(on) {
  S.on = !!on && DEV; store();
  if (S.on) draw();
  return S.on;
}

// statistics for the shown window (or `seconds`), also for tests and the console (__hpgraph.stats())
export function hpStats(seconds = WINDOWS[S.win]) {
  const from = S.t - seconds, bs = S.buckets.filter((b) => b.t >= from);
  if (!bs.length) return null;
  let lo = Infinity, loT = 0, loMax = 1, hi = -Infinity, drop = 0, dropPct = 0, rise = 0, peak = -Infinity, peakPct = 0, trough = Infinity;
  for (const b of bs) {
    if (b.lo < lo) { lo = b.lo; loT = b.t; loMax = b.max; }
    if (b.hi > hi) hi = b.hi;
    // biggest drop = largest fall from a running peak to a later low; biggest rise the mirror image
    if (b.hi > peak) { peak = b.hi; peakPct = b.hi / b.max; }
    if (peak - b.lo > drop) { drop = peak - b.lo; dropPct = peakPct - b.lo / b.max; }
    if (b.lo < trough) trough = b.lo;
    if (b.hi - trough > rise) rise = b.hi - trough;
  }
  const last = bs[bs.length - 1];
  return {
    seconds, now: last.last, max: last.max, nowPct: last.last / last.max,
    min: lo, minPct: lo / loMax, minAgo: S.t - loT, hi, hiPct: hi / last.max,
    drop, dropPct, rise,
    session: { seconds: S.t, taken: S.taken, gained: S.gained, bigHit: S.bigHit, min: S.minHp, minPct: S.minPct, minAgo: S.t - S.minT, deaths: S.deaths },
  };
}

// one step of play time; the animation frame calls it, tools/regress/hpgraph.mjs drives it directly
export function stepHpGraph(dt) {
  const p = G.player;
  if (!p || !p.stats) return;
  // a new run, hero or Depth Trial (start or replay) starts a fresh graph
  if (p !== S.player || (G.trial || null) !== S.trial) { S.player = p; S.trial = G.trial || null; resetHpGraph(); }
  if (G.mode !== 'play') { S.prevHp = p.hp; return; }    // menus and pauses are gaps, not flat lines
  const hp = Math.max(0, p.hp), max = Math.max(1, p.stats.maxHp);
  if (S.prevHp !== null) {
    const d = hp - S.prevHp;
    if (d < 0) { S.taken -= d; if (-d > S.bigHit) S.bigHit = -d; }
    else if (d > 0 && !(S.wasDead && !p.dead)) S.gained += d;   // a debug revive is not healing
  }
  if (p.dead && !S.wasDead) S.deaths++;
  S.wasDead = !!p.dead; S.prevHp = hp;
  if (hp < S.minHp || (hp === S.minHp && hp / max < S.minPct)) { S.minHp = hp; S.minPct = hp / max; S.minT = S.t; }
  S.t += dt;
  if (!S.cur || S.t - S.cur.t >= STEP) {
    S.cur = { t: S.t, lo: hp, hi: hp, last: hp, max };
    S.buckets.push(S.cur);
    const from = S.t - KEEP;
    if (S.buckets[0].t < from) S.buckets.splice(0, S.buckets.findIndex((b) => b.t >= from));
  } else {
    const c = S.cur; if (hp < c.lo) c.lo = hp; if (hp > c.hi) c.hi = hp; c.last = hp; c.max = max;
  }
}

const fmt = (n) => (Math.abs(n) >= 10000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`);
const pct = (f) => `${Math.round(f * 100)} %`;
const ago = (s) => (s < 1 ? 'now' : `${Math.round(s)} s ago`);

function draw() {
  if (!ctx) return;
  const W = cv.width, H = cv.height, dpr = cv.width / cv.clientWidth || 1;
  const win = WINDOWS[S.win], t1 = Math.max(S.t, win), t0 = t1 - win;
  ctx.clearRect(0, 0, W, H);
  const x = (t) => ((t - t0) / win) * W, y = (f) => H - 2 * dpr - Math.max(0, Math.min(1, f)) * (H - 4 * dpr);
  // grid: 25 / 50 / 75 %, and the low-life line at 30 % (where the HUD starts to pulse)
  ctx.lineWidth = 1 * dpr;
  for (const g of [0.25, 0.5, 0.75]) { ctx.strokeStyle = '#ffffff18'; ctx.beginPath(); ctx.moveTo(0, y(g)); ctx.lineTo(W, y(g)); ctx.stroke(); }
  const bs = S.buckets.filter((b) => b.t >= t0 - STEP);
  if (bs.length) {
    // filled area under the curve
    ctx.beginPath(); ctx.moveTo(x(bs[0].t), H);
    for (const b of bs) ctx.lineTo(x(b.t), y(b.last / b.max));
    ctx.lineTo(x(bs[bs.length - 1].t), H); ctx.closePath();
    ctx.fillStyle = '#c8323c22'; ctx.fill();
    // the low inside each step as a thin whisker, so a hit healed back within 0.1 s still shows
    ctx.strokeStyle = '#ff6a6a55';
    for (const b of bs) if (b.lo < b.last) { ctx.beginPath(); ctx.moveTo(x(b.t), y(b.lo / b.max)); ctx.lineTo(x(b.t), y(b.last / b.max)); ctx.stroke(); }
    // the curve: red where life falls, green where it rises, pale where it holds
    ctx.lineWidth = 2 * dpr; ctx.lineJoin = 'round';
    for (let i = 1; i < bs.length; i++) {
      const a = bs[i - 1], b = bs[i], fa = a.last / a.max, fb = b.last / b.max;
      if (b.t - a.t > STEP * 3) continue; // gap (menu, pause)
      ctx.strokeStyle = fb < fa - 1e-4 ? '#ff4a4a' : fb > fa + 1e-4 ? '#5ee07a' : '#e8d8c0';
      ctx.beginPath(); ctx.moveTo(x(a.t), y(fa)); ctx.lineTo(x(b.t), y(fb)); ctx.stroke();
    }
  }
  const st = hpStats(win);
  if (st) {
    // minimum: dashed line across and a dot where it happened
    ctx.setLineDash([4 * dpr, 4 * dpr]); ctx.strokeStyle = '#ffb04aaa'; ctx.lineWidth = 1 * dpr;
    ctx.beginPath(); ctx.moveTo(0, y(st.minPct)); ctx.lineTo(W, y(st.minPct)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ffb04a'; ctx.beginPath(); ctx.arc(x(S.t - st.minAgo), y(st.minPct), 3.5 * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.font = `${11 * dpr}px 'Alegreya Sans',sans-serif`; ctx.fillStyle = '#ffcf8a';
    const ly = y(st.minPct), above = ly > 16 * dpr;
    ctx.fillText(`min ${pct(st.minPct)}`, 4 * dpr, above ? ly - 4 * dpr : ly + 12 * dpr);
    const s = st.session;
    txt.innerHTML =
      `<div><b>Now</b><span>${fmt(st.now)} / ${fmt(st.max)} · ${pct(st.nowPct)}</span></div>` +
      `<div><b class="mn">Min</b><span>${fmt(st.min)} · ${pct(st.minPct)} · ${ago(st.minAgo)}</span></div>` +
      `<div><b>Max</b><span>${fmt(st.hi)} · ${pct(st.hiPct)}</span></div>` +
      `<div><b class="dn">Biggest drop</b><span>−${fmt(st.drop)} · ${pct(st.dropPct)}</span></div>` +
      `<div><b class="up">Biggest rise</b><span>+${fmt(st.rise)}</span></div>` +
      `<div class="sep"><b>Since reset</b><span>${fmtTime(s.seconds)}${s.deaths ? ` · ${s.deaths} death${s.deaths > 1 ? 's' : ''}` : ''}</span></div>` +
      `<div><b class="mn">Lowest</b><span>${fmt(s.min)} · ${pct(s.minPct)} · ${ago(s.minAgo)}</span></div>` +
      `<div><b class="dn">Taken</b><span>−${fmt(s.taken)} · ${fmt(s.taken / Math.max(1, s.seconds))}/s</span></div>` +
      `<div><b class="up">Gained</b><span>+${fmt(s.gained)} · ${fmt(s.gained / Math.max(1, s.seconds))}/s</span></div>` +
      `<div><b class="dn">Biggest hit</b><span>−${fmt(s.bigHit)}</span></div>`;
  } else txt.innerHTML = '<div><span>Waiting for play …</span></div>';
}
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function build() {
  const css = document.createElement('style');
  css.textContent = `
#hpGraph{position:fixed;right:16px;bottom:46px;width:300px;z-index:11;display:none;background:#0b0706d9;border:1px solid #f2c04855;border-radius:10px;padding:8px 10px 8px;font:12px 'Alegreya Sans',sans-serif;color:#e8d8c0;box-shadow:0 4px 16px #0008;user-select:none}
#hpGraph .hg-head{display:flex;align-items:center;gap:6px;margin-bottom:5px}
#hpGraph .hg-head h4{margin:0;flex:1;font:800 13px Cinzel,serif;color:#f2c048;letter-spacing:.03em}
#hpGraph button{font:700 11px 'Alegreya Sans',sans-serif;color:#e8d8c0;background:#ffffff12;border:1px solid #ffffff30;border-radius:6px;padding:1px 7px;cursor:pointer}
#hpGraph button:hover{border-color:#f2c048;color:#fff}
#hpGraph canvas{display:block;width:100%;height:110px;background:#0006;border-radius:6px}
#hpGraph .hg-txt{margin-top:6px}
#hpGraph .hg-txt div{display:flex;justify-content:space-between;padding:1px 0}
#hpGraph .hg-txt div.sep{border-top:1px solid #ffffff1c;margin-top:3px;padding-top:4px}
#hpGraph .hg-txt b{font-weight:700;opacity:.85}
#hpGraph .hg-txt span{font-variant-numeric:tabular-nums}
#hpGraph .mn{color:#ffcf8a}#hpGraph .dn{color:#ff7a7a}#hpGraph .up{color:#7ee89a}
#hpGraph .hg-keys{margin-top:4px;font-size:11px;opacity:.55;text-align:right}`;
  document.head.appendChild(css);
  el = document.createElement('div'); el.id = 'hpGraph';
  el.innerHTML = `<div class="hg-head"><h4>Life</h4><button data-a="win" title="Time window: click to cycle"></button><button data-a="reset" title="Start the statistics over">Reset</button></div>
<canvas></canvas><div class="hg-txt"></div><div class="hg-keys">F8 hide · red falls · green rises · dashed = min</div>`;
  document.body.appendChild(el);
  cv = el.querySelector('canvas'); ctx = cv.getContext('2d', { willReadFrequently: true }); // drawn by the CPU: survives a graphics loss (ADR 0112)
  txt = el.querySelector('.hg-txt'); winBtn = el.querySelector('[data-a=win]');
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(280 * d); cv.height = Math.round(110 * d); };
  size(); addEventListener('resize', size);
  const label = () => { winBtn.textContent = `${WINDOWS[S.win] >= 60 ? `${WINDOWS[S.win] / 60} min` : `${WINDOWS[S.win]} s`} ▸`; };
  label();
  el.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'win') { S.win = (S.win + 1) % WINDOWS.length; store(); label(); draw(); }
    else if (a === 'reset') resetHpGraph();
    e.target.blur?.();
  });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
}

export function initHpGraph() {
  load(); build();
  if (!DEV) S.on = false;
  addEventListener('keydown', (e) => {
    if (e.code !== 'F8' || !DEV) return;
    e.preventDefault(); setHpGraph(!S.on);
  });
  let last = performance.now(), redraw = 0, shown = false;
  const tick = (now) => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    stepHpGraph(dt);
    // only over a run: not on the title, slot or hero screens
    const show = S.on && !!G.player && !!G.map && !OFF_MODES.has(G.mode);
    if (show !== shown) { shown = show; el.style.display = show ? 'block' : 'none'; }
    if (show && (redraw -= dt) <= 0) { redraw = 1 / 15; draw(); }   // 15 redraws a second are plenty
  };
  requestAnimationFrame(tick);
  if (typeof window !== 'undefined') window.__hpgraph = { stats: hpStats, reset: resetHpGraph, show: setHpGraph, step: stepHpGraph, state: S };
}
