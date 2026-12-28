// Touch controls for phones and tablets (docs/adr/0136-touch-controls.md).
// They speak the gamepad's language: the left thumb is the left stick, the right thumb aims and shoots, the skill bar's
// slots become round buttons under the right thumb. Everything lands in input.js `Touch`; poll() merges it like a pad.
//   left part of the screen    a stick appears under the thumb and follows it when it slides too far
//   shoot button, right part   hold = primary attack, the aim assist picks the foe; slide = aim there (twin-stick)
//   other skill buttons        press = use; sliding off a fighting skill aims it, held Multishot repeats
//   lock                       a tap switches it on and off (no thumb is free to hold it)
//   menus                      tap a row or tile, tap it again to use it; every sign in the hint lines is a button (signs: ui.js TI)
// Layout: view.js scales the whole stage onto the phone; sizes for thumbs are real pixels (index.html, --k).
import { G } from './state.js';
import { In, Touch } from './input.js';
import { TOUCH, winW, winH, localPoint, layoutTouch } from './view.js';
import { PLAYER } from './data.js';
import { setAway, unlockAudio } from './audio.js';
import { gameAway } from './onegame.js';
import { setPerfOverlay, perfOverlayOn } from './perf.js';

export const TOUCH_TUNE = {
  radius: 52,      // px: full deflection of the walking stick
  dead: 0.16,      // share of the radius that does nothing
  aimDead: 16,     // px: a thumb that rests on a button moves this much without meaning to aim
  aimHold: 0.45,   // s the last aim counts after the thumb left, so that a skill right after it goes the same way
  split: 0.42,     // share of the window's width that belongs to the walking stick
};
const T = TOUCH_TUNE;
// How big the walking stick is (pause menu, ADR 0144): drawing and thumb travel grow together
export const STICK = { choices: [1, 1.2, 1.35, 1.5], size: 1 };
const STICK_KEY = 'seraphfall.stick';
try { const v = +localStorage.getItem(STICK_KEY); if (STICK.choices.includes(v)) STICK.size = v; } catch (e) { /* storage unavailable */ }
const applyStick = () => document.documentElement.style.setProperty('--stick', String(STICK.size));
export const stickLabel = () => (STICK.size === 1 ? 'Normal' : `+${Math.round((STICK.size - 1) * 100)} %`);
/** One size further (d = 1 or -1); wraps with wrap, stops at the ends without. */
export function stepStick(d, wrap = false) {
  const n = STICK.choices.length, i = STICK.choices.indexOf(STICK.size) + d;
  STICK.size = STICK.choices[wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]; applyStick();
  try { localStorage.setItem(STICK_KEY, String(STICK.size)); } catch (e) { /* storage unavailable */ }
}
const $ = (id) => document.getElementById(id);
const BTN = { skSword: 'attack', skBow: 'bow', skSpell: 'spell', skHeal: 'heal', skDodge: 'dodge', skPortal: 'portal', skLock: 'lock', skMap: 'map', skUpg: 'quickUpgrade', skInv: 'inv', skPause: 'pause' };
const HOLD = { attack: 1, bow: 1, spell: 1 };
// screens where B / Esc means "back": they get a round button for it
const BACK = { slots: 1, ach: 1, class: 1, inv: 1, pause: 1, settings: 1, codex: 1, altar: 1, debug: 1, tools: 1, trial: 1, lab: 1 };

const fingers = new Map(); // pointerId -> { kind: 'move' | 'aim', act, x0, y0, el }
let host = {}, stick = null, knob = null, back = null, aimT = 0, playing = false, lastCls = '', lastBack = null, ghost = false;

const used = () => { if (In.lastDevice !== 'touch') In.lastDevice = 'touch'; };

function release(id) {
  const f = fingers.get(id); if (!f) return;
  fingers.delete(id);
  f.el?.classList.remove('press');
  if (f.kind === 'move') { Touch.move.x = Touch.move.y = 0; stick.classList.remove('on'); stick.style.transform = knob.style.transform = ''; }
  else if (f.act && ![...fingers.values()].some((o) => o.act === f.act)) Touch.held[f.act] = false;
}
export function releaseTouch() {
  for (const id of [...fingers.keys()]) release(id);
  Touch.aim.x = Touch.aim.y = 0; Touch.held = {}; aimT = 0;
}

function press(id, act, p, el) {
  if (act === 'lock') { Touch.held.lock = !Touch.held.lock; return; }
  Touch.pressed.add(act);
  if (HOLD[act]) { Touch.held[act] = true; fingers.set(id, { kind: 'aim', act, x0: p.x, y0: p.y, el }); }
  else fingers.set(id, { kind: 'tap', el });
  el?.classList.add('press');
}
function placeStick(f, x, y) {
  const k = TOUCH.k;
  stick.style.transform = `translate(${f.x0 * k}px,${f.y0 * k}px)`;
  knob.style.transform = `translate(${x * k}px,${y * k}px)`;
}

function down(e) {
  if (e.pointerType === 'mouse') return;
  used(); ghost = false;
  const p = localPoint(e.clientX, e.clientY), sk = e.target.closest?.('#skills .sk');
  if (G.mode !== 'play') { if (e.target.id === 'c') Touch.pressed.add('confirm'); return; } // skips the staged scenes and the credits
  ghost = true; // the click this touch ends in must not reach a menu that opened under the finger
  if (sk && BTN[sk.id]) { e.preventDefault(); press(e.pointerId, BTN[sk.id], p, sk); }
  else if (e.target.id !== 'c') { ghost = false; return; } // the travel list, a prompt
  else if (p.x < winW() * T.split) {
    if ([...fingers.values()].some((f) => f.kind === 'move')) return;
    const f = { kind: 'move', x0: p.x, y0: p.y }; fingers.set(e.pointerId, f);
    stick.classList.add('on'); placeStick(f, 0, 0);
  } else press(e.pointerId, 'attack', p, $('skSword'));
  Touch.pressed.add('confirm'); // the Archon's scenes run inside play and wait for it (archonscenes.js)
  try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
}
function move(e) {
  const f = fingers.get(e.pointerId); if (!f || f.kind === 'tap') return;
  const p = localPoint(e.clientX, e.clientY);
  let dx = p.x - f.x0, dy = p.y - f.y0, l = Math.hypot(dx, dy);
  if (f.kind === 'aim') {
    if (l < T.aimDead) return; // back in the middle: the last direction stays
    Touch.aim.x = dx / l; Touch.aim.y = dy / l; f.aims = true; aimT = T.aimHold;
    return;
  }
  const R = T.radius * STICK.size;
  if (l > R) { f.x0 += dx * (1 - R / l); f.y0 += dy * (1 - R / l); dx *= R / l; dy *= R / l; l = R; } // the base follows
  const m = l / R, v = m < T.dead ? 0 : Math.min(1, (m - T.dead) / (0.75 - T.dead));
  Touch.move.x = v ? dx / l * v : 0; Touch.move.y = v ? dy / l * v : 0;
  placeStick(f, dx, dy);
}

// The menus' hint lines name actions with a sign (ui.js glyph): on glass the sign and its words are the button.
// Caught before the screens' own click handlers, which would run the same action a second time.
function hintTap(e) {
  if (In.lastDevice !== 'touch') return;
  if (ghost) { ghost = false; e.preventDefault(); e.stopPropagation(); return; }
  const t = e.target, opt = t.closest('.opt, .sslot, .arow, .wpc');
  if (opt) return;
  const line = t.closest('#invHints > span, #altarHints > span, #wayp .wph, #prompt, #hcSel, .tact');
  let g = t.closest('[data-glyph]');
  if (!g && line) g = [...line.querySelectorAll('[data-glyph]')].at(-1);
  const name = g?.dataset.glyph;
  if (!name || name === 'nav') return;
  e.preventDefault(); e.stopPropagation();
  Touch.pressed.add(name);
}

const full = () => document.fullscreenElement || document.webkitFullscreenElement;
// Only from a tap. Android can also hold the picture sideways while it is full screen; an iPhone has neither.
async function fullScreen() {
  const d = document.documentElement;
  try {
    if (full()) { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    await (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch (e) { /* refused here: the game runs in its window */ }
}

function build() {
  const layer = document.createElement('div'); layer.id = 'touch';
  layer.innerHTML = '<div id="tStick"><i></i></div>';
  document.body.appendChild(layer);
  stick = $('tStick'); knob = stick.firstChild;
  back = document.createElement('button'); back.id = 'tBack'; back.type = 'button'; back.setAttribute('aria-label', 'Back'); back.textContent = '✕';
  back.addEventListener('click', (e) => { e.stopPropagation(); Touch.pressed.add('back'); });
  document.body.appendChild(back);
  const can = document.fullscreenEnabled || document.webkitFullscreenEnabled;
  if (can) {
    const b = document.createElement('button'); b.id = 'fullBtn'; b.type = 'button'; b.setAttribute('aria-label', 'Full screen'); b.textContent = '⛶';
    b.addEventListener('click', (e) => { e.stopPropagation(); fullScreen(); });
    $('title').appendChild(b);
  }
  $('optFps').addEventListener('click', () => { setPerfOverlay(!perfOverlayOn()); $('optFps').textContent = fpsLabel(); });
  $('optFps').textContent = fpsLabel();
  // upright: please turn the phone (outside the body, which is scaled and turned)
  const r = document.createElement('div'); r.id = 'turn';
  r.innerHTML = `<div class="ph"></div><h2>Turn your phone</h2><p>Seraphfall is played sideways.</p>${can ? '<button type="button" data-t="full">Full screen</button>' : ''}<button type="button" data-t="side">My screen does not turn</button>`;
  r.addEventListener('click', (e) => {
    const t = e.target.closest('button')?.dataset.t;
    if (t === 'full') fullScreen();
    if (t === 'side') { TOUCH.sideways = true; relayout(); }
  });
  document.documentElement.appendChild(r);
}
const fpsLabel = () => `Frame rate display: ${perfOverlayOn() ? 'on' : 'off'}`;
// other listeners may have measured the stage before the new size was set
function relayout() { layoutTouch(); dispatchEvent(new Event('resize')); }

export function initTouch(h) {
  host = h;
  if (!TOUCH.on) return;
  build(); applyStick(); used();
  addEventListener('pointerdown', down, { passive: false });
  addEventListener('pointermove', move);
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, (e) => release(e.pointerId));
  addEventListener('click', hintTap, true);
  for (const ev of ['contextmenu', 'gesturestart', 'dblclick']) addEventListener(ev, (e) => e.preventDefault()); // long press, pinch, double tap
  addEventListener('resize', () => { releaseTouch(); if (document.documentElement.classList.contains('upright')) host.pause(); });
  // the phone goes into the pocket or another app comes up: pause, and no music from a game nobody sees
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { releaseTouch(); host.pause(); setAway(true); } else if (!gameAway()) { setAway(false); if (G.mode !== 'loading') unlockAudio(); }
  });
}

/** Once per frame, before poll(). */
export function updateTouch(dt) {
  if (!TOUCH.on) return;
  const now = G.mode === 'play' && !G.player?.dead;
  if (playing && !now) releaseTouch(); // a menu opened under the thumbs
  playing = now;
  const on = In.lastDevice === 'touch', cls = `${on}${now}${!!Touch.held.lock}`;
  if (cls !== lastCls) {
    lastCls = cls; document.documentElement.classList.toggle('tplay', on); document.documentElement.classList.toggle('tlive', on && now);
    $('touch').classList.toggle('show', on && now); $('skLock').classList.toggle('held', !!Touch.held.lock);
  }
  const b = on && !!BACK[G.mode]; if (b !== lastBack) { lastBack = b; back.classList.toggle('show', b); }
  if (!now) return;
  // the aim: as long as a thumb holds it, and a moment longer
  if ([...fingers.values()].some((f) => f.aims)) aimT = T.aimHold; else if (aimT > 0) aimT -= dt;
  if (aimT <= 0) Touch.aim.x = Touch.aim.y = 0;
  // held Multishot: again as soon as it can be cast, like the held right mouse button (mouse.js)
  const p = G.player;
  if (Touch.held.bow && p?.path === 'bow' && (p.multiCd || 0) <= 0 && p.mana >= Math.round(PLAYER.multishot.cost * p.stats.costMul)) Touch.pressed.add('bow');
}
// for tests and the console
export const touchDebug = () => ({ fingers: fingers.size, move: { ...Touch.move }, aim: { ...Touch.aim }, held: { ...Touch.held }, w: winW(), h: winH(), k: TOUCH.k });
if (typeof window !== 'undefined') window.__touch = touchDebug;
