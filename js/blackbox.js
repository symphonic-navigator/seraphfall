// Flight recorder for crashes and freezes (ADR 0100): when the game freezes, the next start says where.
//
// Three things can stop the picture, and each leaves a different trace:
//   1. an exception: `guarded()` around the parts of a frame catches it, notes the stack and lets the rest of the
//      frame go on, so one broken step no longer stops the drawing. Errors outside the loop are noted too.
//   2. an endless loop: nothing runs any more, so nothing can be noted afterwards. Therefore every step of a frame
//      writes its name to localStorage before it starts, and the frame ends with 'idle'. A start that finds another
//      name there knows the step the last session hung in, plus the snapshot of the fight taken at most a second before.
//   3. a lost graphics context: noted by its event.
// The step names and snapshots are written in dev mode only (they cost a little every frame); errors always are.
// Reports stay in localStorage (`seraphfall.crashes`, window.__crashes()), and in dev mode go to the artifact's
// database: collection `fightlogs`, documents with kind 'crash' (no fight number, so the fight list ignores them).
import { G } from './state.js';
import { DEV } from './dev.js';

export const BLACKBOX = { keep: 20, beat: 1, near: 16, collection: 'fightlogs' };
const LOG = 'seraphfall.crashes', STEP = 'seraphfall.bb.step', SNAP = 'seraphfall.bb.snap';

const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage full or unavailable */ } };
const parse = (s) => { try { return JSON.parse(s); } catch (e) { return null; } };
const r2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v)); // NaN must stay visible

let step = 'idle', extra = () => ({}), tell = () => {}, on = false;
const seen = new Map(); // error text -> its report

/** The step of the frame that starts now ('idle' = the frame is done). */
export function mark(name) {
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
  return report(last === 'idle' ? 'gone' : 'hang', { step: last, snap });
}

let beatT = 0;
/** Once per frame, after everything else: the frame is done. `dt` = real seconds. */
export function endFrame(dt) {
  mark('idle');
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
  if (found?.what === 'hang') tell(`The last session froze in "${found.step}". Noted for Claude.`);
  return found;
}
