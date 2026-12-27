// Seraphfall — performance overlay: FPS, frame times, draw calls, triangles and shadow lights.
// F3 (or ?fps in the URL) toggles it, F4 switches all shadows off and on for comparison.
// The keys and the remembered choice belong to dev mode (dev.js, ADR 0041); ?fps works for anyone.
import { G } from './state.js';
import { lightingInfo } from './lighting.js';
import { DEV } from './dev.js';
import { resInfo, frameLimitLabel } from './resscale.js';

const KEY = 'seraphfall.fps';
let on = false, el = null;
let frames = 0, acc = 0, worst = 0, shown = { fps: 0, avg: 0, worst: 0 };

function ensureEl() {
  if (el) return el;
  el = document.createElement('div');
  el.id = 'perf';
  Object.assign(el.style, {
    position: 'fixed', left: '12px', bottom: '12px', zIndex: 60, pointerEvents: 'none',
    font: '12px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', color: '#e8e2d0',
    background: 'rgba(10,8,14,0.72)', border: '1px solid rgba(255,220,150,0.25)', borderRadius: '6px',
    padding: '6px 9px', whiteSpace: 'pre', display: 'none',
  });
  document.body.appendChild(el);
  return el;
}

export function setPerfOverlay(v) {
  on = v; ensureEl().style.display = on ? 'block' : 'none';
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage unavailable */ }
}
export const perfOverlayOn = () => on;

export function toggleShadows() {
  const r = G.renderer; if (!r) return false;
  r.shadowMap.enabled = !r.shadowMap.enabled;
  G.scene.traverse((o) => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.needsUpdate = true; }); });
  return r.shadowMap.enabled;
}

export function initPerf() {
  let saved = false; try { saved = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage unavailable */ }
  const asked = new URLSearchParams(location.search).has('fps');
  if (DEV || asked) setPerfOverlay((DEV && saved) || asked);
  addEventListener('keydown', (e) => {
    if (!DEV) return;
    if (e.code === 'F3') { e.preventDefault(); setPerfOverlay(!on); }
    if (e.code === 'F4') { e.preventDefault(); toggleShadows(); }
  });
}

// frame cost since the last call, for the fight recorder's snapshots (once a second in a fight, fightrec.js):
// fps, worst frame, script time (js, all of it; draw, its part that hands the frame to the GPU) and GPU time in ms, render scale, triangles of the level without its shadows
let tick = { n: 0, t: 0, worst: 0, js: 0, draw: 0 };
let t0 = 0, t1 = 0;
export const frameStart = () => { t0 = performance.now(); };
export const frameDraw = () => { t1 = performance.now(); };
export function perfTick() {
  const k = tick, r1 = (v) => Math.round(v * 10) / 10; tick = { n: 0, t: 0, worst: 0, js: 0, draw: 0 };
  if (!k.n || !k.t) return null;
  return { fps: Math.round(k.n / k.t), worst: r1(k.worst * 1000), js: r1(k.js / k.n), draw: r1(k.draw / k.n), gpu: resInfo.gpuMs == null ? null : r1(resInfo.gpuMs), res: Math.round(resInfo.scale * 100), kTris: Math.round((resInfo.tris || 0) / 1000), calls: resInfo.calls || 0 };
}

// call once per frame, after renderer.render(); rawDt is the real (unclamped) frame time in seconds
export function updatePerf(rawDt) {
  tick.n++; tick.t += rawDt; tick.worst = Math.max(tick.worst, rawDt);
  const now = performance.now(); tick.js += now - t0; tick.draw += now - t1;
  if (!on) return;
  frames++; acc += rawDt; worst = Math.max(worst, rawDt);
  if (acc >= 0.5) {
    shown = { fps: frames / acc, avg: (acc / frames) * 1000, worst: worst * 1000 };
    frames = 0; acc = 0; worst = 0;
    const r = G.renderer, li = G.map ? lightingInfo() : null;
    const px = r.getPixelRatio(), w = r.domElement.width, h = r.domElement.height;
    el.textContent =
      `${shown.fps.toFixed(0).padStart(3)} FPS   ${shown.avg.toFixed(1)} ms  (worst ${shown.worst.toFixed(1)} ms)\n` +
      `draw calls ${resInfo.calls || 0}   triangles ${((resInfo.tris || 0) / 1000).toFixed(0)}k\n` +
      `shadows ${r.shadowMap.enabled ? 'on' : 'OFF'}` + (li ? `   torch lights ${li.active}, ${li.shadowed} with shadow + hero` : '') + '\n' +
      `canvas ${w}×${h} px @ ${px}x   level ${resInfo.scene.replace('x', '×')}   resolution ${Math.round(resInfo.scale * 100)}% (${resInfo.mode}), ${{ fsr: 'FSR 1', smooth: 'smooth', native: 'native' }[resInfo.up] || '…'}\n` +
      `GPU ${resInfo.gpuMs != null ? resInfo.gpuMs.toFixed(1) + ' ms' : resInfo.timer ? '…' : 'n/a'}   budget ${resInfo.refMs.toFixed(1)} ms   limit ${frameLimitLabel()}   F3 hide · F4 shadows`;
  }
}
