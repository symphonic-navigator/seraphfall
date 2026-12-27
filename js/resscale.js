// Seraphfall — adaptive render resolution (ADR 0083).
// On a weak GPU (Chris' laptop iGPU) the frame is bound by the pixels shaded, so when frames miss the
// display's refresh the level is drawn below full resolution and FSR 1 brings it back up (fsr.js, ADR 0113).
// The canvas itself always keeps its full resolution; the HUD is HTML and stays sharp.
//
// How it decides: with EXT_disjoint_timer_query_webgl2 it reads how long the GPU really took per frame
// and aims for RES.aim of the refresh interval. Without the extension it goes by the frame interval
// and steps back up again if a step down didn't help (then the CPU, not the pixels, was the limit).
//
// ?res=auto (default) | full | 0.8 (a fixed scale); the debug menu cycles the same choices and
// remembers them. The F3 overlay shows the scale and the GPU time.
import { G } from './state.js';
import { TOUCH } from './view.js';

export const RES = {
  min: 0.6,        // never below 60 % of the full resolution (per axis)
  step: 0.05,      // scales snap to this grid, so the picture isn't resized every half second
  aim: 0.8,        // GPU time target, as a share of the refresh interval
  high: 0.95,      // above this share the scale goes down
  low: 0.6,        // below this share (and under full) the scale goes up
  window: 0.5,     // seconds of frames per decision
  maxFps: 75,      // don't trade resolution for more than this many frames per second
  maxRatio: 2,     // device pixel ratio cap (as before)
  fixed: [1, 0.85, 0.7],
};
// phones and tablets (ADR 0136): their screens have far more pixels than their GPU can shade, and heat is the limit
if (TOUCH.on) Object.assign(RES, { min: 0.5, maxRatio: 1.5, maxFps: 60, fixed: [1, 0.75, 0.5] });
const KEY = 'seraphfall.res';

// Frame rate limit (pause menu, ADR 0137): a phone on a 120 Hz screen would otherwise draw 120 pictures a second
// and heat up. The browser only calls once per screen refresh, so the limit works by leaving calls out.
export const FRAME = { choices: [30, 60, 0], limit: TOUCH.on ? 60 : 0 }; // 0 = unlimited
const FRAME_KEY = 'seraphfall.frameLimit';
try { const v = localStorage.getItem(FRAME_KEY); if (v !== null && FRAME.choices.includes(+v)) FRAME.limit = +v; } catch (e) { /* storage unavailable */ }
export const frameLimitLabel = () => (FRAME.limit ? `${FRAME.limit} fps` : 'Unlimited');
/** One choice further (d = 1 or -1); wraps with wrap, stops at the ends without. */
export function stepFrameLimit(d, wrap = false) {
  const n = FRAME.choices.length, i = FRAME.choices.indexOf(FRAME.limit) + d;
  FRAME.limit = FRAME.choices[wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  try { localStorage.setItem(FRAME_KEY, String(FRAME.limit)); } catch (e) { /* storage unavailable */ }
}
let due = 0;
/** Is it time for a frame? now: the time requestAnimationFrame hands over, in ms. */
export function frameDue(now) {
  if (!FRAME.limit) return true;
  const step = 1000 / FRAME.limit, slack = step / 10; // refreshes never come exactly on time
  if (now < due - slack) return false;
  // On time: count from this frame, or a 60.2 Hz screen would drift against the plan and drop a frame every few seconds.
  // Late (the limit doesn't divide the refresh rate, 90 Hz say): keep to the plan, so the limit holds on average.
  due = now < due + slack ? now + step : Math.max(due + step, now);
  return true;
}

let renderer = null, gl = null, ext = null;
let mode = 'auto';          // 'auto' | a number (fixed scale)
let scale = 1, base = 1;
let refEst = 1 / 60;        // the display's frame interval, learned from the fastest frames seen
const queries = [];         // GPU timer queries in flight
let active = null;
let acc = { t: 0, n: 0, gpu: 0, gpuN: 0 };
let trial = null;           // without timers: { from, before } after a step down, to check it helped
let lockUntil = 0, lockAt = 1;
export const resInfo = { scale: 1, gpuMs: null, refMs: 1000 / 60, timer: false, mode: 'auto', changes: 0, scene: '', up: '' }; // scene: size of the picture the level is drawn into, up: how it reaches the screen

export function initResScale(r) {
  renderer = r; gl = r.getContext();
  ext = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') || null;
  resInfo.timer = !!ext;
  // a lost context takes its timers with it; asking the old ones is an error on every frame (ADR 0112)
  const drop = () => { queries.length = 0; active = null; ext = null; };
  r.domElement.addEventListener('webglcontextlost', drop);
  r.domElement.addEventListener('webglcontextrestored', () => { drop(); ext = gl.getExtension?.('EXT_disjoint_timer_query_webgl2') || null; });
  base = Math.min(devicePixelRatio || 1, RES.maxRatio);
  const q = new URLSearchParams(location.search).get('res');
  let saved = null; try { saved = localStorage.getItem(KEY); } catch (e) { /* storage unavailable */ }
  setResMode(q ?? saved ?? 'auto', false);
  addEventListener('resize', () => { base = Math.min(devicePixelRatio || 1, RES.maxRatio); apply(); });
}

export function setResMode(m, remember = true) {
  mode = m === 'full' ? 1 : m === 'auto' || m == null ? 'auto' : Math.max(RES.min, Math.min(1, +m || 1));
  if (mode !== 'auto') scale = mode; else scale = 1;
  resInfo.mode = mode === 'auto' ? 'auto' : `${Math.round(mode * 100)}%`;
  if (remember) try { localStorage.setItem(KEY, String(mode === 1 ? 'full' : mode)); } catch (e) { /* storage unavailable */ }
  apply();
}
// debug menu: Auto -> 100 % -> 85 % -> 70 % -> Auto
export function cycleResMode() {
  const order = ['auto', ...RES.fixed];
  const i = order.findIndex((x) => x === mode);
  setResMode(order[(i + 1) % order.length]);
  return resInfo.mode;
}
export const resModeLabel = () => (mode === 'auto' ? `Auto (now ${Math.round(scale * 100)}%)` : resInfo.mode);

/** Share of the full resolution (per axis) the level is drawn at. */
export const renderScale = () => scale;

function apply() {
  if (!renderer) return;
  if (Math.abs(renderer.getPixelRatio() - base) > 0.001) renderer.setPixelRatio(base);
  resInfo.scale = scale;
}

// around the main scene's render call
export function gpuBegin() {
  if (!ext || active) return;
  const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); active = q;
}
export function gpuEnd() {
  if (!active) return;
  gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(active); active = null;
  // collect finished queries (oldest first; results arrive a frame or two late)
  while (queries.length) {
    const q = queries[0];
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
    queries.shift();
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { acc.gpu += ns / 1e6; acc.gpuN++; }
    gl.deleteQuery(q);
  }
  if (queries.length > 8) { gl.deleteQuery(queries.shift()); } // a driver that never answers
}

const snap = (s) => Math.max(RES.min, Math.min(1, Math.round(s / RES.step) * RES.step));

// once per frame with the real frame interval in seconds
export function updateResScale(rawDt) {
  if (!renderer || rawDt <= 0 || rawDt > 0.25) return; // tab switches and loading stalls say nothing
  acc.t += rawDt; acc.n++;
  if (acc.t < RES.window) return;
  const interval = acc.t / acc.n;
  // the display's refresh: the fastest windows seen (a menu or an empty hall runs at it), drifting back slowly
  refEst = Math.min(refEst * 1.0005, 1 / 60, Math.max(1 / 240, interval));
  const budget = Math.max(refEst, 1 / RES.maxFps, FRAME.limit ? 1 / FRAME.limit : 0);
  resInfo.refMs = budget * 1000;
  const gpuMs = acc.gpuN ? acc.gpu / acc.gpuN : null;
  resInfo.gpuMs = gpuMs;
  acc = { t: 0, n: 0, gpu: 0, gpuN: 0 };
  const playing = G.mode === 'play' && !!G.map;
  if (mode !== 'auto' || !playing) return;

  let next = scale;
  if (gpuMs != null) {
    // pixels cost roughly scale², so the scale that hits the aim is sqrt(aim / share) of this one
    const share = gpuMs / (budget * 1000);
    if (share > RES.high || (share < RES.low && scale < 1)) next = snap(scale * Math.sqrt(RES.aim / share));
  } else {
    const slow = interval > budget * 1.1, easy = interval < budget * 1.03;
    const now = performance.now() / 1000;
    if (trial) {
      // did the last step down help? if not, the pixels weren't the limit: go back and stay there a while
      if (interval > trial.before * 0.97) { next = trial.from; lockUntil = now + 30; lockAt = trial.from; }
      trial = null;
    } else if (slow && scale > RES.min && !(now < lockUntil && scale <= lockAt)) {
      next = snap(scale - 0.1); trial = { from: scale, before: interval };
    } else if (easy && scale < 1) {
      resInfo.easyT = (resInfo.easyT || 0) + RES.window;
      if (resInfo.easyT >= 4) { next = snap(scale + RES.step); resInfo.easyT = 0; }
    }
    if (!easy) resInfo.easyT = 0;
  }
  if (next !== scale) { scale = next; resInfo.changes++; apply(); }
}
