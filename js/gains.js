// Upgrade gain floaters (ADR 0062). Chris, 2026-12-20: "When you upgrade your setup and close the inventory, it
// should pop up from below: +25 DPS, +6 % life steal, that kind of thing. Really punchy, right when you close it.
// They should rise and then burst, rise and burst. Readable, but not covering the screen forever."
//
//   gainSnapshot()     the hero's sheet as worn now (gearsim.js liveSheet: the game's own numbers)
//   popGains(before)   what changed since that snapshot, as one floater per stat: they rise from below the hero,
//                      one after another, each stops in its own row of a short column and bursts into sparks
//
// The inventory takes a snapshot when it opens and pops the difference when it closes (whatever was changed in
// between: Upgrade all, a single piece, a gem); the quick upgrade (D-pad up / U in play) pops right away. Losses
// are shown too, in red (never withhold information from the player), after the gains.
import * as THREE from 'three';
import { G } from './state.js';
import { sfx } from './audio.js';
import { stageW, stageH } from './view.js';

export const GAINS = {
  rise: 1.5,     // s, one floater from appearing to its burst being gone
  stagger: 0.14, // s between two floaters
  maxLines: 7,   // more changes than that: the rest is summed up in one "+N more" line
  row: 34,       // px between the rows the floaters stop in
  top: 92,       // px above the hero where the first row sits
  from: 46,      // px below the hero where they start
};

// What is shown, in this order. d(a, b) gives the change (b = after); fmt the text; tiny changes are left out.
const pct = (a, b) => (a > 0 ? (b / a - 1) * 100 : 0);
const pts = (a, b) => (b - a) * 100;
const STATS = [
  { k: 'dps', label: 'DPS', col: '#ffb070', d: (a, b) => b.dps - a.dps, min: 0.5, n: 0 },
  { k: 'life', label: 'Life', col: '#ff7070', d: (a, b) => b.life - a.life, min: 0.5, n: 0 },
  { k: 'armor', label: 'Armor', col: '#d6dde8', d: (a, b) => b.armor - a.armor, min: 0.5, n: 0 },
  { k: 'lifesteal', label: 'Life steal', col: '#ff5a8a', d: (a, b) => pts(a.lifesteal, b.lifesteal), min: 0.05, unit: '%', n: 1 },
  { k: 'spellSteal', label: 'Spell life steal', col: '#ff5a8a', d: (a, b) => pts(a.spellSteal, b.spellSteal), min: 0.05, unit: '%', n: 1 },
  { k: 'regen', label: 'Life / s', col: '#8aff9a', d: (a, b) => b.regen - a.regen, min: 0.05, n: 1 },
  { k: 'critChance', label: 'Crit chance', col: '#ffd0f0', d: (a, b) => pts(a.critChance || 0, b.critChance || 0), min: 0.05, unit: '%', n: 1 },
  { k: 'critMul', label: 'Crit damage', col: '#ffd0f0', d: (a, b) => pts(a.critMul || 1, b.critMul || 1), min: 0.5, unit: '%', n: 0 },
  { k: 'atkSpd', label: 'Attack speed', col: '#ffe08a', d: (a, b) => pct(a.atkSpd, b.atkSpd), min: 0.5, unit: '%', n: 0 },
  { k: 'eliteDmg', label: 'vs elites', col: '#d8a0ff', d: (a, b) => pts(a.eliteDmg, b.eliteDmg), min: 0.5, unit: '%', n: 0 },
  { k: 'mythic', label: 'Mythic damage', col: '#d8a0ff', d: (a, b) => pts(a.mythic, b.mythic), min: 0.5, unit: '%', n: 0 },
  { k: 'mana', label: 'Mana', col: '#8ab8ff', d: (a, b) => b.mana - a.mana, min: 0.5, n: 0 },
  { k: 'manaRegen', label: 'Mana / s', col: '#8ab8ff', d: (a, b) => b.manaRegen - a.manaRegen, min: 0.05, n: 1 },
  { k: 'manaOnHit', label: 'Mana on hit', col: '#8ab8ff', d: (a, b) => b.manaOnHit - a.manaOnHit, min: 0.05, n: 1 },
  { k: 'costMul', label: 'Mana cost', col: '#8ab8ff', d: (a, b) => pts(a.costMul, b.costMul), min: 0.5, unit: '%', n: 0, inv: true },
  { k: 'spellArea', label: 'Spell area', col: '#b8a0ff', d: (a, b) => pct(a.spellArea, b.spellArea), min: 0.5, unit: '%', n: 0 },
  { k: 'speed', label: 'Move speed', col: '#ffe08a', d: (a, b) => pct(a.speed, b.speed), min: 0.5, unit: '%', n: 0 },
  { k: 'dodgeCd', label: 'Roll cooldown', col: '#ffe08a', d: (a, b) => b.dodgeCd - a.dodgeCd, min: 0.02, unit: ' s', n: 2, inv: true },
];

// gearsim.js is loaded late: a static import would pull lab.js into inventory.js' import cycle (entities.js BOSS
// before init). The first snapshot is only taken when the hero opens the bag, long after this has loaded.
let liveSheet = () => null;
import('./gearsim.js').then((m) => { liveSheet = m.liveSheet; });

export const gainSnapshot = () => { try { return liveSheet(); } catch (e) { console.warn('gain snapshot', e); return null; } };

// the lines for a change from sheet a to sheet b: [{ text, col, good }], gains first, then losses
export function gainLines(a, b) {
  if (!a || !b || a.path !== b.path) return [];
  const up = [], down = [];
  if (b.resonant && !a.resonant) up.push({ text: 'Resonance!', col: '#ffd860', good: true, big: true });
  if (a.resonant && !b.resonant) down.push({ text: 'Resonance lost', col: '#ff5050', good: false });
  for (const st of STATS) {
    const v = st.d(a, b);
    if (!(Math.abs(v) >= st.min)) continue;
    const good = st.inv ? v < 0 : v > 0;
    const num = Math.abs(v).toFixed(st.n);
    const text = `${v > 0 ? '+' : '−'}${num}${st.unit || ''} ${st.label}`;
    (good ? up : down).push({ text, col: good ? st.col : '#ff5050', good });
  }
  const all = [...up, ...down];
  if (all.length > GAINS.maxLines) {
    const rest = all.splice(GAINS.maxLines - 1);
    all.push({ text: `+${rest.length} more`, col: '#cfc6e6', good: true, small: true });
  }
  return all;
}

// ---------------------------------------------------------------- the floaters
let layer = null;
function ensureLayer() {
  if (layer) return layer;
  const css = document.createElement('style');
  css.textContent = `
#gains{position:fixed;inset:0;pointer-events:none;z-index:21;overflow:hidden}
#gains .gain{position:absolute;left:0;top:0;white-space:nowrap;font-weight:900;font-size:25px;letter-spacing:.02em;
  -webkit-text-stroke:1px rgba(0,0,0,.55);text-shadow:0 0 10px currentColor,0 2px 0 #000,0 0 3px #000;will-change:transform,opacity,filter}
#gains .gain.big{font-size:30px;letter-spacing:.06em}
#gains .gain.small{font-size:18px;opacity:.9}
#gains .gain.bad{font-size:21px}
#gains .spark{position:absolute;left:0;top:0;width:6px;height:6px;border-radius:50%;background:currentColor;
  box-shadow:0 0 8px currentColor,0 0 2px #fff;will-change:transform,opacity}`;
  document.head.appendChild(css);
  layer = document.createElement('div'); layer.id = 'gains';
  document.body.appendChild(layer);
  return layer;
}

const V = new THREE.Vector3();
// the hero's spot on the screen (chest height); the middle of the screen if there is no camera yet
function heroScreen() {
  const p = G.player;
  if (!p?.pos || !G.camera) return { x: stageW() / 2, y: stageH() / 2 };
  V.set(p.pos.x, 1.2, p.pos.z).project(G.camera);
  return { x: (V.x * 0.5 + 0.5) * stageW(), y: (-V.y * 0.5 + 0.5) * stageH() };
}

function sparks(box, x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const s = document.createElement('div');
    s.className = 'spark'; s.style.color = col;
    box.appendChild(s);
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, r = 34 + Math.random() * 38;
    const dx = Math.cos(a) * r * 1.6, dy = Math.sin(a) * r;
    const anim = s.animate([
      { transform: `translate(${x}px,${y}px) scale(1.3)`, opacity: 1 },
      { transform: `translate(${x + dx}px,${y + dy + 10}px) scale(.2)`, opacity: 0 },
    ], { duration: 420 + Math.random() * 160, easing: 'cubic-bezier(.2,.8,.4,1)' });
    anim.onfinish = () => s.remove();
  }
}

// pop the change since `before` (a gainSnapshot); returns how many lines rose
export function popGains(before) {
  if (!before) return 0;
  const lines = gainLines(before, gainSnapshot());
  if (!lines.length) return 0;
  const box = ensureLayer(), h = heroScreen(), T = GAINS.rise * 1000;
  sfx('upgrade');
  lines.forEach((ln, i) => {
    const el = document.createElement('div');
    el.className = 'gain' + (ln.big ? ' big' : '') + (ln.small ? ' small' : '') + (ln.good ? '' : ' bad');
    el.textContent = ln.text; el.style.color = ln.col; el.style.opacity = '0';
    box.appendChild(el);
    const w = el.offsetWidth, x = h.x - w / 2;
    const y0 = h.y + GAINS.from;
    const yEnd = h.y - GAINS.top - (lines.length - 1) * GAINS.row + i * GAINS.row; // first line in the top row
    const at = (y, s) => `translate(${x}px,${y}px) scale(${s})`;
    const delay = i * GAINS.stagger * 1000;
    const anim = el.animate([
      { offset: 0, transform: at(y0, 0.35), opacity: 0, filter: 'brightness(2.2) blur(2px)' },
      { offset: 0.1, transform: at(y0 - (y0 - yEnd) * 0.35, 1.35), opacity: 1, filter: 'brightness(1.8) blur(0px)' },
      { offset: 0.24, transform: at(y0 - (y0 - yEnd) * 0.8, 1), opacity: 1, filter: 'brightness(1.15) blur(0px)' },
      { offset: 0.62, transform: at(yEnd, 1), opacity: 1, filter: 'brightness(1) blur(0px)' },
      { offset: 0.74, transform: at(yEnd - 4, 1.12), opacity: 1, filter: 'brightness(1.6) blur(0px)', easing: 'cubic-bezier(.5,0,.9,.4)' },
      { offset: 1, transform: at(yEnd - 14, 2.1), opacity: 0, filter: 'brightness(2.6) blur(5px)' },
    ], { duration: T, delay, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'backwards' });
    anim.onfinish = () => el.remove();
    // the burst: sparks fly from the word as it blows up
    setTimeout(() => { sparks(box, h.x, yEnd + el.offsetHeight / 2, ln.col, ln.small ? 6 : 12); sfx('gainPop'); }, delay + T * 0.8);
  });
  return lines.length;
}
