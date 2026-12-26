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

// ---- phones and tablets (touch.js, ADR 0136)
// The menus and the HUD are made for a stage about 1280 x 720 large. A phone on its side is about 850 x 390, so there the
// body keeps a comfortable size of its own (TOUCH.h high) and is scaled down onto the screen as one piece; anything that has
// to fit a thumb is given in real pixels times --k. `sideways`: a phone whose screen does not turn (some apps are locked
// upright) can play with the whole game turned by 90 degrees; winW/winH and localPoint speak the turned coordinates.
const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const TOUCH = { on: false, sideways: false, h: 560, k: 1 };
if (typeof window !== 'undefined') TOUCH.on = params.has('touch') ? params.get('touch') !== 'off' : matchMedia('(hover: none) and (pointer: coarse)').matches;
const upright = () => innerHeight > innerWidth;
/** The window as the player sees it, in CSS pixels. Use these instead of innerWidth / innerHeight. */
export const winW = () => (TOUCH.on && TOUCH.sideways && upright() ? innerHeight : innerWidth);
export const winH = () => (TOUCH.on && TOUCH.sideways && upright() ? innerWidth : innerHeight);
/** A touch or mouse position in that window. */
export const localPoint = (x, y) => (TOUCH.on && TOUCH.sideways && upright() ? { x: y, y: innerWidth - x } : { x, y });
/** Was this click on the right half of the element (the + side of a slider row)? */
export function rightHalf(ev, el) {
  const r = el.getBoundingClientRect();
  return TOUCH.on && TOUCH.sideways && upright() ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2;
}
const fitStage = () => { const w = winW(), h = winH(), sh = Math.min(h, w * 9 / 16); return { left: (w - sh * 16 / 9) / 2, top: (h - sh) / 2, width: sh * 16 / 9, height: sh }; };
export function layoutTouch() {
  if (!TOUCH.on) return;
  const st = document.documentElement.style, f = fitStage(), vh = Math.max(TOUCH.h, f.height), s = f.height / vh, turned = winW() !== innerWidth;
  TOUCH.k = 1 / s;
  const px = (n, v) => st.setProperty(n, `${v.toFixed(3)}px`);
  px('--sw', vh * 16 / 9); px('--sh', vh); px('--ww', winW() / s); px('--wh', winH() / s);
  st.setProperty('--k', TOUCH.k.toFixed(4));
  st.setProperty('--stage', `translate(-50%,-50%) ${turned ? 'rotate(90deg) ' : ''}scale(${s.toFixed(5)})`);
  document.documentElement.classList.toggle('upright', upright() && !TOUCH.sideways);
}
if (TOUCH.on) {
  document.documentElement.classList.add('touch');
  layoutTouch(); addEventListener('resize', layoutTouch, true); addEventListener('orientationchange', layoutTouch, true);
}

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
  const r = TOUCH.on ? fitStage() : b.getBoundingClientRect(), v = { left: r.left, top: r.top, width: r.width, height: r.height, w: b.clientWidth || innerWidth, h: b.clientHeight || innerHeight };
  if (r.width > 0) box = v;
  return v;
}
export const stageW = () => stageRect().w;
export const stageH = () => stageRect().h;

// debug / test hook
if (typeof window !== 'undefined') window.__view = { VIEW, UI_PREFS, setUiScale, stageW, stageH };
