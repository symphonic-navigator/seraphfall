// The stage and the interface size (ADR 0080).
// The game is drawn in one 16:9 box (the body, see index.html): every player sees the same slice of the world,
// whatever the window. Black bars fill the rest. Code that places things in screen pixels asks stageW()/stageH()
// instead of innerWidth/innerHeight; mouse code goes through the canvas rect, which already knows the offset.
// The interface size (pause menu) scales the HUD and the menus with CSS zoom through the --ui variable.

export const VIEW = {
  aspect: 16 / 9,
  // interface size: 1 = the original layout; the pause menu steps in `step` between min and max
  ui: { min: 0.8, max: 1.3, step: 0.05, def: 1 },
};

const KEY = 'seraphfall.ui';
export const UI_PREFS = { scale: VIEW.ui.def };
try { Object.assign(UI_PREFS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* storage unavailable */ }

const clampUi = (v) => {
  const U = VIEW.ui;
  return Math.round(Math.min(U.max, Math.max(U.min, +v || U.def)) / U.step) * U.step;
};
export function setUiScale(v) {
  UI_PREFS.scale = +clampUi(v).toFixed(2);
  try { localStorage.setItem(KEY, JSON.stringify(UI_PREFS)); } catch (e) { /* ignore */ }
  applyUiScale();
  return UI_PREFS.scale;
}
// one step up or down; at the top a confirm press wraps to the bottom (like Map opacity)
export function stepUiScale(d) { return setUiScale(UI_PREFS.scale + d * VIEW.ui.step); }
export const uiScale = () => UI_PREFS.scale;
function applyUiScale() { document.documentElement.style.setProperty('--ui', String(UI_PREFS.scale)); }
UI_PREFS.scale = +clampUi(UI_PREFS.scale).toFixed(2);
applyUiScale();

// the stage size in CSS pixels (the body box); falls back to the window before the body exists
// Asking the browser makes it lay out the page on the spot, several times a frame after the HUD has changed. The box only
// changes with the window, so it is measured then and remembered.
let box = null;
const forget = () => { box = null; };
if (typeof window !== 'undefined') {
  addEventListener('resize', forget, true); // this module loads first: before anyone else hears of the new size
  document.addEventListener('fullscreenchange', forget, true);
  const watch = () => new ResizeObserver(forget).observe(document.body);
  if (document.body) watch(); else addEventListener('DOMContentLoaded', watch);
}
/** The stage in the window, in CSS pixels: { left, top, width, height, w, h } (w, h = whole pixels). */
export function stageRect() {
  if (box) return box;
  const b = document.body; if (!b) return { left: 0, top: 0, width: innerWidth, height: innerHeight, w: innerWidth, h: innerHeight };
  const r = b.getBoundingClientRect(), v = { left: r.left, top: r.top, width: r.width, height: r.height, w: b.clientWidth || innerWidth, h: b.clientHeight || innerHeight };
  if (r.width > 0) box = v;
  return v;
}
export const stageW = () => stageRect().w;
export const stageH = () => stageRect().h;

// debug / test hook
if (typeof window !== 'undefined') window.__view = { VIEW, UI_PREFS, setUiScale, stageW, stageH };
