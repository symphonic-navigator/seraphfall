// Flight recorder for crashes and freezes (ADR 0100): when the game freezes, the next start says where.
//
// Three things can stop the picture, and each leaves a different trace:
//   1. an exception: `guarded()` around the parts of a frame catches it, notes the stack and lets the rest of the
//      frame go on, so one broken step no longer stops the drawing. Errors outside the loop are noted too.
//   2. an endless loop: nothing runs any more, so nothing can be noted afterwards. Therefore every step of a frame
//      writes its name to localStorage before it starts, and the frame ends with 'idle'. A start that finds another
//      name there knows the step the last session hung in, plus the snapshot of the fight taken at most a second before.
//   3. a lost graphics context: noted by its event.
//   4. a stall that ends by itself: the next frame sees the gap and notes how long it was and what stood still, our own
//      step, the browser's main thread, or only the picture (no frame was asked for: graphics process or desktop).
// The step names and snapshots are written in dev mode only (they cost a little every frame); errors always are.
// Reports stay in localStorage (`seraphfall.crashes`, window.__crashes()), and in dev mode go to the artifact's
// database: collection `fightlogs`, documents with kind 'crash' (no fight number, so the fight list ignores them).
import { G } from './state.js';
import { DEV } from './dev.js';

export const BLACKBOX = { keep: 20, beat: 1, stall: 1.5, stallsKept: 15, near: 16, collection: 'fightlogs' };
const LOG = 'seraphfall.crashes', STEP = 'seraphfall.bb.step', SNAP = 'seraphfall.bb.snap', STILL = 'seraphfall.bb.still';

const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage full or unavailable */ } };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v)); // NaN must stay visible

let step = 'idle', extra = () => ({}), tell = () => {}, on = false;
let markAt = performance.now(), slow = { step: 'idle', ms: 0 }, slowBefore = slow; // the slowest step of this frame and of the one before
const seen = new Map(); // error text -> its report

/** The step of the frame that starts now ('idle' = the frame is done). */
export function mark(name) {
  const n = performance.now(); if (step !== 'idle' && n - markAt > slow.ms) slow = { step, ms: n - markAt };
  markAt = n;
  step = name;
  if (on) write(STEP, name);
}

/** Runs one part of a frame; an exception in it is noted and the frame goes on with the next part. */
export function guarded(name, fn, ...args) {
  mark(name);
  try { return fn(...args); } catch (e) { noteError(e); return undefined; }
}

/** What the game looks like right now: small enough to write once a second. */
export function snapshot() {
  try { return look(); } catch (e) { return { at: new Date().toISOString(), broken: String(e?.message || e) }; } // the state may be what broke
}
function look() {
  const p = G.player, s = { at: new Date().toISOString(), mode: G.mode, depth: G.level, seed: G.levelSeed, time: r2(G.time) };
  if (p?.pos) {
    Object.assign(s, { x: r2(p.pos.x), z: r2(p.pos.z), face: r2(p.face), hp: r2(p.hp), mana: r2(p.mana), lvl: p.lvl });
    s.near = (G.enemies || []).filter((e) => !(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > BLACKBOX.near)).slice(0, 40)
      .map((e) => [e.name, r2(e.pos.x), r2(e.pos.z), r2(e.hp), e.dead ? 'dead' : e.gap?.phase || e.state, r2(e.face)].join(' '));
  }
  s.counts = { foes: G.enemies?.length, shots: G.projs?.length, pickups: G.pickups?.length, traps: G.traps?.length };
  const heap = performance.memory?.usedJSHeapSize;
  if (heap) s.heapMB = Math.round(heap / 1048576);
  Object.assign(s, extra());
  return s;
}

export function crashes() { return parse(read(LOG)) || []; }

function report(what, data) {
  const r = { kind: 'crash', what, id: `crash-${new Date().toISOString().replace(/[:.]/g, '-')}-${what}`, at: new Date().toISOString(), ...data };
  write(LOG, JSON.stringify([r, ...crashes()].slice(0, BLACKBOX.keep)));
  if (DEV) upload(r);
  return r;
}
async function upload(r) {
  try {
    const db = await window.claude?.use?.('db');
    if (db) await db.collection(BLACKBOX.collection).doc(r.id).set(r);
  } catch (e) { console.warn('crash report kept in this browser only', e?.code || e); }
}

/** Notes an exception once per message and place; repeats (every frame) only count up in memory. */
export function noteError(e, where = step) {
  const stack = String(e?.stack || e).slice(0, 3000), key = stack.slice(0, 400);
  const known = seen.get(key);
  if (known) { known.times++; return known; }
  console.error(`[${where}]`, e);
  const r = report('error', { step: where, stack, snap: snapshot() }); r.times = 1;
  seen.set(key, r);
  if (DEV) tell(`Error in "${where}", noted for Claude: ${String(e?.message || e).slice(0, 90)}`);
  return r;
}

/** What the last session left behind: a report if it ended inside a frame or without closing, else null. */
export function autopsy() {
  const last = read(STEP), snap = parse(read(SNAP));
  if (!last || last === 'closed') return null;
  const still = +read(STILL) || 0; // seconds without a frame, while the tab was in view, when the session ended
  return report(last === 'idle' ? 'gone' : 'hang', { step: last, snap, ...(still ? { noFrames: still } : {}) });
}

// ---- stalls that end by themselves
// A timer runs beside the frames. If it kept running, the page was alive and only the picture stood still.
let frameAt = performance.now(), timerAt = performance.now(), timerGap = 0, hiddenAt = 0, hidden = 0, stalls = 0, still = 0;
let long = []; // long tasks and animation frames the browser reports, with the script behind them
function watch() {
  const n = performance.now();
  timerGap = Math.max(timerGap, n - timerAt); timerAt = n;
  const s = document.hidden || hidden ? 0 : Math.floor((n - frameAt) / 1000);
  if (s !== still && (s >= 2 || still)) { still = s >= 2 ? s : 0; write(STILL, String(still)); }
}
function initStalls() {
  hiddenAt = document.hidden ? performance.now() : 0;
  document.addEventListener('visibilitychange', () => {
    const n = performance.now();
    if (document.hidden) hiddenAt = n; else if (hiddenAt) { hidden += n - hiddenAt; hiddenAt = 0; }
  });
  write(STILL, '0');
  setInterval(watch, 250);
  for (const type of ['longtask', 'long-animation-frame']) try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 300) long.push({ type, at: e.startTime, ms: Math.round(e.duration), scripts: (e.scripts || []).slice(0, 4).map((s) => `${s.invoker || s.name} ${s.sourceURL || ''} ${Math.round(s.duration)} ms`) }); long = long.slice(-20); }).observe({ type });
  } catch (e) { /* this browser doesn't report them */ }
}
/** What stood still in a gap of `ms`, given the slowest step, the longest gap of the timer and the time out of view. */
export function stallKind({ ms, slowMs, timerMs, hiddenMs }) {
  if (ms - hiddenMs < BLACKBOX.stall * 1000) return null; // the tab was out of view: no frames is how it should be
  if (slowMs > ms / 2) return 'step';
  return timerMs > (ms - hiddenMs) / 2 ? 'main thread' : 'picture';
}
function noteStall(dt) {
  const n = performance.now(); watch();
  const d = { ms: Math.round(dt * 1000), hiddenMs: Math.round(hidden), timerMs: Math.round(timerGap), slowStep: slowBefore.step, slowMs: Math.round(slowBefore.ms) };
  const kind = G.mode === 'loading' ? null : stallKind(d), from = frameAt - slowBefore.ms - 100;
  if (kind && stalls < BLACKBOX.stallsKept) {
    stalls++;
    const snap = snapshot(), at = new Date(Date.now() - d.ms).toISOString();
    // the browser hands in its long tasks a moment later
    setTimeout(() => report('stall', { stood: kind, step: d.slowStep, from: at, ...d, tasks: long.filter((t) => t.at + t.ms > from && t.at < n), snap }), 1500);
    if (d.ms - d.hiddenMs > 3000) tell(`The picture stood still for ${Math.round((d.ms - d.hiddenMs) / 1000)} s (${kind === 'step' ? `our step "${d.slowStep}"` : kind === 'picture' ? 'the browser drew no frames' : 'the browser was blocked'}). Noted for Claude.`);
  }
}

let beatT = 0;
/** Once per frame, after everything else: the frame is done. `dt` = real seconds. */
export function endFrame(dt) {
  mark('idle');
  if (on) {
    if (dt > BLACKBOX.stall) noteStall(dt);
    // `dt` runs from the start of the frame before to the start of this one: the steps of this frame belong to the next gap
    frameAt = performance.now(); timerGap = 0; hidden = 0; slowBefore = slow; slow = { step: 'idle', ms: 0 };
  }
  if (!on || (beatT -= dt) > 0) return;
  beatT = BLACKBOX.beat;
  write(SNAP, JSON.stringify(snapshot()));
}

/** How a graphics loss ended (gfxguard.js). */
export function noteGraphics(data) { return report('graphics-end', { step, snap: snapshot(), ...data }); }

/** opts: canvas (graphics context events), info() -> extra snapshot fields, more() -> extra fields of a graphics report (may be slow), toast(text) */
export function initBlackbox({ canvas, info, toast, more = () => ({}) } = {}) {
  if (info) extra = info;
  if (toast) tell = toast;
  addEventListener('error', (ev) => { if (ev.error) noteError(ev.error, `outside the frame (${step})`); });
  addEventListener('unhandledrejection', (ev) => { if (ev.reason instanceof Error) noteError(ev.reason, 'promise'); });
  // one report per incident: a browser that restores and loses the context every second would write one a second
  let lostAt = -1e9;
  canvas?.addEventListener('webglcontextlost', () => { const n = performance.now(); if (n - lostAt > 30000) report('graphics', { step, snap: snapshot(), ...more() }); lostAt = n; });
  addEventListener('pagehide', () => { if (on) write(STEP, 'closed'); });
  addEventListener('pageshow', () => { if (on) write(STEP, step); });
  if (typeof window !== 'undefined') window.__crashes = crashes;
  const found = DEV ? autopsy() : null;
  on = DEV;
  if (on) initStalls();
  if (found?.what === 'hang') tell(`The last session froze in "${found.step}". Noted for Claude.`);
  return found;
}
