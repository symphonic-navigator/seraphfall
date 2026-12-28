// First steps (ADR 0109, on the gamepad too since ADR 0148): a small list under the life bars on a new hero's first depth that names
// the keys and ticks each one off once it was used. It follows the control preset, switches it with a click and never
// shows on touch, where the buttons carry their signs. Gone for good once every step is done, it was closed or the first depth is left.
import { G } from './state.js';
import { In, CONTROLS, CONTROL_PRESETS, CONTROL_NAMES, setControlPreset } from './input.js';
import { glyph } from './ui.js';
import { gemUpgradeCount } from './inventory.js';

export const KB_INTRO = { linger: 2.5, maxT: 240 }; // s the finished list stays; s of play after which it leaves on its own
const KEY = 'seraphfall.kbIntro';
let over = false;
try { over = localStorage.getItem(KEY) === '1'; } catch { /* private mode */ }

const key = (t) => `<span class="glyph g-kb">${t}</span>`;
const stickSign = (t) => `<span class="glyph g-heal">${t}</span> stick`;
const st = { run: null, done: new Set(), t: 0, endT: 0, html: '' };
let el = null;

const SKILLS = { sword: ['Sword or axe', 'Cleave', 'Shield Charge (hold: block)'], bow: ['Shoot', 'Multishot', 'Snare trap'], magic: ['Wand bolts', 'Arcane Nova', 'Mythic Burst'] };
const onPad = () => In.lastDevice === 'pad';
function steps(path) {
  const pr = onPad() ? 'pad' : CONTROLS.preset, [a, b, c] = SKILLS[path] || SKILLS.bow;
  return [
    ['move', pr === 'pad' ? `${stickSign('L')}: walk` : pr === 'click' ? `${glyph('attack')} on the floor: walk there` : `${key('W')}${key('A')}${key('S')}${key('D')} Walk`],
    ['attack', pr === 'pad' ? `${glyph('attack')} ${a} (hold), ${stickSign('R')}: aim` : pr === 'click' ? `${glyph('attack')} on a foe: attack (hold), ${key('Shift')} + ${glyph('attack')}: attack in place`
      : pr === 'keys' ? `${glyph('attack')} ${a} (hold), arrow keys aim` : `${glyph('attack')} ${a} at the cursor (hold)`],
    ['bow', `${glyph('bow')} ${b}`],
    ['spell', `${glyph('spell')} ${c}`],
    ['dodge', `${glyph('dodge')} Dodge roll, get out of red ground`],
    ['heal', `${glyph('heal')} Heal`],
    ['lock', `${glyph('lock')} Hold: lock on to one foe`],
    ['inv', `${glyph('inv')} Inventory, ${glyph('map')} map, ${glyph('pause')} menu with all keys`],
  ];
}

export function endKbIntro() {
  over = true;
  try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
  hide();
}
function hide() { if (el?.classList.contains('show')) el.classList.remove('show'); }

function panel() {
  if (el) return el;
  el = document.getElementById('kbIntro');
  el?.addEventListener('click', (ev) => {
    const p = ev.target.closest('[data-preset]')?.dataset.preset;
    if (p) setControlPreset(p); else if (ev.target.closest('[data-close]')) endKbIntro();
  });
  return el;
}

// The first gem that would make the hero stronger (ADR 0148): gems are socketed by hand, and nothing else says so. The panel
// stays until the bag is opened, or for GEM_HINT.maxT seconds of play, once per browser.
export const GEM_HINT = { every: 1, maxT: 45 };
const GEM_KEY = 'seraphfall.gemHint';
const gem = { over: false, t: 0, check: 0 };
try { gem.over = localStorage.getItem(GEM_KEY) === '1'; } catch { /* private mode */ }
function endGemHint() { gem.over = true; try { localStorage.setItem(GEM_KEY, '1'); } catch { /* ignore */ } hide(); }
function gemHint(dt) {
  if (gem.over || !G.player || G.lab || G.trial) return '';
  if (!gem.t) { // look once a second
    if ((gem.check -= dt) > 0) return '';
    gem.check = GEM_HINT.every;
    if (!gemUpgradeCount()) return '';
  }
  if ((gem.t += dt) > GEM_HINT.maxT) { endGemHint(); return ''; }
  return `<div class="kh">Your first gem</div><div class="ks">${glyph('inv')} Open the inventory, select the gem in the bag or under <b>Gems</b>, then ${glyph('confirm')} <b>Socket…</b> and choose a socket.</div><div class="kn">Gems never go in by themselves.</div>`;
}

// Once per frame of play, after the mouse was read (main.js updatePlay). It only looks at the input.
export function updateKbIntro(dt) {
  if (over || !steps1(dt)) draw(gemHint(dt));
}
function draw(html) {
  if (!html) { hide(); return; }
  const e = panel(); if (!e) return;
  if (html !== st.html) { e.innerHTML = html; st.html = html; }
  e.classList.add('show');
}
// the list of the first steps; true while it is on screen
function steps1(dt) {
  const p = G.player;
  if (!p || G.lab || G.trial || G.map?.isTown || (G.deepest || 1) > 1 || In.lastDevice === 'touch') {
    if ((G.deepest || 1) > 1 && st.run === G.run && st.run) endKbIntro(); // left the first depth with the list open
    return false;
  }
  if (st.run !== G.run) { st.run = G.run; st.done.clear(); st.t = 0; st.endT = 0; }
  st.t += dt;
  const d = st.done;
  if (Math.hypot(In.move.x, In.move.y) > 0.3) d.add('move');
  for (const k of ['attack', 'bow', 'spell', 'lock']) if (In.held[k] || In.pressed[k]) d.add(k);
  for (const k of ['dodge', 'heal']) if (In.pressed[k]) d.add(k);
  if (In.pressed.map) d.add('inv');
  const list = steps(p.path);
  if (list.every(([id]) => d.has(id))) { st.endT += dt; if (st.endT > KB_INTRO.linger) { endKbIntro(); return false; } }
  else if (st.t > KB_INTRO.maxT) { endKbIntro(); return false; }
  const html = `<div class="kh">First steps <span data-close title="Close">✕</span></div>`
    + list.map(([id, t]) => `<div class="ks ${d.has(id) ? 'done' : ''}">${t}</div>`).join('')
    + (onPad() ? '' : `<div class="kp">${CONTROL_PRESETS.map((c) => `<span data-preset="${c}" class="${c === CONTROLS.preset ? 'on' : ''}">${CONTROL_NAMES[c]}</span>`).join('')}</div>`
    + `<div class="kn">${CONTROLS.preset === 'keys' ? 'Good for a trackpad: no pointing needed.' : 'On a trackpad? Keyboard only aims by itself.'} F9 switches too.</div>`);
  draw(html); return true;
}
// opening the bag counts as its step (updatePlay leaves before the list is updated)
export function kbIntroInv() { if (!over) st.done.add('inv'); if (gem.t) endGemHint(); }
export { hide as hideKbIntro };
