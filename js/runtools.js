// Playtest tools (ADR 0087): one dev-mode panel for a normal run, opened with F7 or from the pause menu and worked
// with the pad, the keys or the mouse. Chris (2026-12-22) tests whole playthroughs now, not single depths, and needs:
//   the life graph (hpgraph.js) one step away
//   restart the depth from its checkpoint, or go back to the start of an earlier depth (save.js checkpoint history)
//   the depth's numbers: damage and life of foes, elites and Uber Elites, pack size, omens; live, kept in the run
//   the hero's build saved by name (the Balancing Lab's character library + the artifact database, for Claude)
// The depth's own values live in G.run.tune['tier:depth'] (trialmul.js runShip lays them over the shipped DEPTH_TUNE),
// so they are saved with the run and survive a death, a restart and a reload. A depth without an entry plays exactly
// as shipped. Turning a knob or an omen marks the run as cheated: it earns no achievements from then on.
//
// Another module can add its own block of rows: addToolSection({ id, title, rows: () => [row, ...] }). A row is
//   { label: () => html, run?: () => {}, step?: (dir) => {}, on?: () => bool, title?: 'hover text' }
// A section's optional tick() runs twice a second during play.
// run = confirm / click, step = left / right (◀ ▶ in the label via `arrows(html)`).
import { G } from './state.js';
import { RUN, DIFFICULTIES, HEROES, MAX_LEVEL } from './data.js';
import { DEV } from './dev.js';
import { In } from './input.js';
import { toast } from './ui.js';
import { sfx } from './audio.js';
import { TM, runShip, shipFor, tuneKey } from './trialmul.js';
import { MODIFIERS, omenFits, omensOver, modName, setModifiers } from './modifiers.js';
import { checkpointList, saveNow } from './save.js';
import { hpGraphOn, setHpGraph } from './hpgraph.js';
import { cheated } from './achievements.js';
import { trialPanel, saveBuild } from './trial.js';
import { SCARCE_TEXT, scarceMana, scarceSwitch, setScarce } from './scarcemana.js';

export const RUNTOOLS = { min: 0.25, max: 10 };
const KNOBS = [
  { k: 'nd', label: 'Foes · damage' }, { k: 'nh', label: 'Foes · life' },
  { k: 'ed', label: 'Elites · damage' }, { k: 'eh', label: 'Elites · life' },
  { k: 'ud', label: 'Uber Elites · damage', note: 'on top of the elite value' }, { k: 'uh', label: 'Uber Elites · life', note: 'on top of the elite value' },
  { k: 'pk', label: 'Pack size', note: 'on restart' },
  { k: 'sm', label: 'Uber reinforcements', note: '0 = none', min: 0 },
];
const ON_RESTART = { horde: 1 }; // spawns its packs while the depth is built
const r2 = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
export const arrows = (html) => `<span data-step="-1">◀</span> ${html} <span data-step="1">▶</span>`;

let host = null; // main.js: restart(depth) -> bool, relight()
const ui = { i: 0, back: 0, armed: null, name: '' };
const sections = [];
export function addToolSection(s) {
  const i = sections.findIndex((x) => x.id === s.id);
  if (i >= 0) sections[i] = s; else sections.push(s);
}

// ---------------------------------------------------------------- the depth's own values
export const tuneOf = (L = G.level) => G.run?.tune?.[tuneKey(RUN.tier, L)] || null;
const shipped = (k) => shipFor(RUN.tier, G.level)[k] ?? 1;
const value = (k) => tuneOf()?.[k] ?? shipped(k);
export function editTune(fn) { // fn gets a copy of the depth's entry to change; other modules may keep their own keys in it
  const key = tuneKey(RUN.tier, G.level), t = { ...(tuneOf() || {}) };
  fn(t);
  const all = { ...(G.run.tune || {}) };
  if (Object.keys(t).length) all[key] = t; else delete all[key];
  G.run.tune = all;
  cheated();
  TM.ship = runShip(RUN.tier, G.level, all, G.levelBuild); // damage at once; life is refitted next frame (trialTick)
  badge(); saveNow();
}
export function setKnob(k, v) {
  const knob = KNOBS.find((x) => x.k === k); if (!knob || !Number.isFinite(+v)) return;
  const n = r2(Math.min(RUNTOOLS.max, Math.max(knob.min ?? RUNTOOLS.min, +v)));
  editTune((t) => { if (n === shipped(k)) delete t[k]; else t[k] = n; });
}
// finer steps for small values, bigger ones where a life multiplier reaches x5
const stepOf = (v) => (v < 2 ? 0.05 : v < 4 ? 0.1 : 0.25);
// the omens of the depth from now on; null = back to what the dice gave on arrival
export function setOmens(ids) {
  if (omensOver()) return; // the Archon has silenced them (ADR 0114)
  const list = ids ? [...new Set(ids.filter((k) => omenFits(k)))] : null;
  setModifiers(list || G.modsRolled || []);
  editTune((t) => { if (list) t.om = list; else delete t.om; });
  host.relight();
}
export function asShipped() {
  const had = tuneOf()?.om;
  if (had) setModifiers(G.modsRolled || []);
  editTune((t) => { for (const k of Object.keys(t)) delete t[k]; });
  if (had) host.relight();
}

// ---------------------------------------------------------------- rows
function restart(L) {
  if (ui.armed !== L) { ui.armed = L; sfx('menu'); render(); return; }
  ui.armed = null; close();
  if (!host.restart(L)) toast(`No checkpoint for depth ${L}`, 'warn');
}
const again = (L) => (ui.armed === L ? ' <b class="warn">Press again: what you did since is lost</b>' : '');
const when = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const defaultName = () => {
  const p = G.player, d = new Date(), two = (n) => String(n).padStart(2, '0');
  return `${(HEROES[p.hero]?.name || p.path).replace('The ', '')} L${p.lvl} ${RUN.tier ? `${RUN.diff.name} ` : ''}D${G.level} ${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};
function store() {
  const name = (ui.name || '').trim() || defaultName();
  const depth = { tune: G.run.tune || {}, values: runShip(RUN.tier, G.level, G.run.tune), omens: [...(G.mods || [])] };
  const inDb = saveBuild(name, depth);
  ui.name = '';
  toast(`Build "${esc(name)}" saved`, 'gold');
  inDb.then((ok) => { if (!ok) toast('Kept in this browser only: no database here', 'warn'); });
}
const flipScarce = () => { setScarce(!scarceSwitch()); badge(); };
function rows() {
  const L = G.level, cps = checkpointList(), here = cps.find((c) => c.L === L), other = cps.filter((c) => c.L !== L);
  // start on the depth just above this one
  if (!other.some((c) => c.L === ui.back)) ui.back = other.filter((c) => c.L < L).at(-1)?.L ?? other[0]?.L ?? 0;
  const b = other.find((c) => c.L === ui.back);
  const stepBack = (d) => { const i = other.indexOf(b); ui.back = other[(i + d + other.length) % other.length].L; ui.armed = null; };
  const out = [
    { label: () => `Life graph: <b>${hpGraphOn() ? 'ON' : 'off'}</b> <small>F8</small>`, run: () => setHpGraph(!hpGraphOn()), step: () => setHpGraph(!hpGraphOn()) },
    { label: () => `Scarce mana (Hunter): <b>${scarceSwitch() ? 'ON' : 'off'}</b> <small>${SCARCE_TEXT}</small>`, cls: scarceSwitch() ? 'changed' : '', run: flipScarce, step: flipScarce },
    { head: 'Restart' },
    here ? { label: () => `Restart depth ${L} from its start${again(L)}`, run: () => restart(L) } : { label: () => `<span class="off">No checkpoint of depth ${L} yet</span>` },
    b ? { label: () => `Go to the start of depth ${arrows(`<b>${b.L}</b>`)} <small>level ${b.lvl}, saved ${when(b.t)}</small>${again(b.L)}`, run: () => restart(b.L), step: other.length > 1 ? stepBack : null }
      : { label: () => '<span class="off">No other depth of this run has a saved start yet</span>' },
    { head: `Depth ${L} · ${RUN.diff.name}: foes` },
  ];
  for (const { k, label, note } of KNOBS) {
    const v = value(k), s = shipped(k);
    out.push({
      label: () => `<span class="lab">${label}${note ? ` <small>${note}</small>` : ''}</span><span class="val">${arrows(`<b>×${v.toFixed(2)}</b>`)}</span><small class="ship">${v === s ? 'as shipped' : `shipped ×${s.toFixed(2)}`}</small>`,
      cls: v === s ? 'knob' : 'knob changed', title: 'Left / right changes it, confirm goes back to the shipped value',
      step: (d) => { const x = value(k); setKnob(k, x + d * stepOf(d < 0 ? x - 0.001 : x)); }, run: () => setKnob(k, s),
    });
  }
  if (!omensOver()) {
    const fixed = Array.isArray(tuneOf()?.om), mods = G.mods || [];
    out.push({ head: `Omens <small>${fixed ? 'your own set' : 'as rolled'}</small>` });
    for (const [id, m] of Object.entries(MODIFIERS)) {
      if (!omenFits(id)) continue;
      const on = mods.includes(id);
      out.push({ label: () => `${on ? '☑' : '☐'} <span class="${m.kind}">${m.icon} ${modName(id)}</span> <small>${esc(m.desc)}${ON_RESTART[id] ? ' (on restart)' : ''}</small>`, cls: on ? 'omen lit' : 'omen', run: () => setOmens(on ? mods.filter((x) => x !== id) : [...mods, id]) });
    }
    out.push({ label: () => 'No omens at all', run: () => setOmens([]) }, { label: () => 'Omens as rolled', run: () => setOmens(null) });
  }
  out.push({ label: () => `Everything on depth ${L} back to as shipped`, run: asShipped });
  for (const s of sections) {
    const r = s.rows();
    if (r?.length) out.push({ head: s.title }, ...r);
  }
  out.push(
    { head: 'Build' },
    { label: () => `Save this build for dev <input id="rtName" maxlength="60" placeholder="${esc(defaultName())}" value="${esc(ui.name)}">`, run: store },
    { head: 'More' },
    { label: () => 'Depth Trials: play this depth as a trial, trial setup', run: () => { close(); trialPanel(); } },
    { label: () => 'Close', run: close },
  );
  return out;
}

// ---------------------------------------------------------------- panel
let list = []; // the selectable rows as shown
export const canOpenTools = () => !!(DEV && G.player && !G.player.dead && G.map && G.run && !G.lab && !G.trial);
export function openRunTools() {
  if (!canOpenTools()) return false;
  ui.armed = null; ui.i = 0;
  G.mode = 'tools'; $('runTools').classList.add('show'); render(); sfx('menu');
  return true;
}
function close() { $('runTools').classList.remove('show'); document.activeElement?.blur?.(); if (G.mode === 'tools') G.mode = 'play'; }
function render() {
  const all = rows(); list = all.filter((r) => !r.head);
  ui.i = Math.min(ui.i, list.length - 1);
  const el = $('rtRows'), top = el.scrollTop;
  let n = -1;
  el.innerHTML = all.map((r) => {
    if (r.head) return `<h4>${r.head}</h4>`;
    n++; return `<div class="rt ${r.cls || ''} ${n === ui.i ? 'sel' : ''}" data-i="${n}"${r.title ? ` title="${esc(r.title)}"` : ''}>${r.label()}</div>`;
  }).join('');
  el.scrollTop = top;
  if (ui.i === 0) el.scrollTop = 0; else el.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
}
function act(i, step = 0) {
  const r = list[i]; if (!r) return;
  if (i !== ui.i) ui.armed = null;
  ui.i = i;
  if (step) { if (!r.step) return; r.step(step); sfx('menu'); } else { if (!r.run) return; r.run(); if (ui.armed === null) sfx('confirm'); }
  if (G.mode === 'tools') render();
}
const typing = () => document.activeElement?.id === 'rtName';
// main.js loop, mode 'tools'
export function handleRunTools() {
  if (typing()) return; // Enter and Escape are handled by the field itself
  if (In.pressed.back || In.pressed.pause) { close(); sfx('menu'); return; }
  if (In.nav.up || In.nav.down) { ui.armed = null; ui.i = (ui.i + (In.nav.down ? 1 : list.length - 1)) % list.length; sfx('menu'); render(); }
  if (In.nav.left || In.nav.right) act(ui.i, In.nav.right ? 1 : -1);
  if (In.pressed.confirm) act(ui.i);
}

// ---------------------------------------------------------------- HUD badge: this depth does not play as shipped
function badge() {
  const b = $('tuneBadge'); if (!b) return;
  const t = !G.lab && !G.trial && G.run ? tuneOf() : null;
  const parts = t ? KNOBS.filter(({ k }) => t[k] !== undefined).map(({ k, label }) => `${label.replace(' · ', ' ')} ×${t[k].toFixed(2)}`).concat(Array.isArray(t.om) ? ['own omens'] : []) : [];
  if (G.run && !G.trial && scarceMana()) parts.push('scarce mana');
  const txt = parts.join(' · ');
  if (b.dataset.txt === txt) return;
  b.dataset.txt = txt; b.classList.toggle('show', !!txt);
  b.innerHTML = txt ? `<b>TUNED</b> depth ${G.level} · ${txt}` : '';
}
let badgeT = 0, badgeSeed = null;
export function runToolsTick(dt) { if ((badgeT -= dt) <= 0 || badgeSeed !== G.levelSeed) { badgeT = 0.5; badgeSeed = G.levelSeed; badge(); for (const s of sections) s.tick?.(); } }

export function initRunTools(h) {
  host = h;
  const css = document.createElement('style');
  css.textContent = `
#runTools{position:fixed;left:0;top:0;bottom:0;width:min(560px,100%);z-index:25;display:none;flex-direction:column;background:#0b0810e6;border-right:1px solid #f2c04855;color:var(--ink);font-size:14px;text-align:left;padding:12px 8px 10px 14px}
#runTools.show{display:flex}
#runTools h3{font-family:Cinzel,serif;color:var(--gold2);font-size:18px;margin:0 0 2px}
#runTools h4{font-family:Cinzel,serif;color:var(--gold);font-size:13px;margin:10px 0 3px}
#runTools small{color:#a89c88}
#rtRows{overflow-y:auto;min-height:0;flex:1;padding-right:6px}
#runTools .rt{padding:3px 8px;border:1px solid transparent;border-radius:7px;cursor:pointer;line-height:1.35}
#runTools .rt.sel{background:#f2c04822;border-color:var(--gold)}
#runTools .knob{display:grid;grid-template-columns:1fr 104px 104px;gap:8px;align-items:center}
#runTools .val{text-align:center;font-variant-numeric:tabular-nums}
#runTools .changed b{color:#ffb04a}
#runTools [data-step]{padding:0 5px}#runTools [data-step]:hover{color:var(--gold2)}
#runTools .off{color:#a89c88}#runTools .warn{color:#ff8a6a}
#runTools .curse{color:#ff9a8a}#runTools .boon{color:#8ae0a0}#runTools .mixed{color:#e0c070}
#runTools .lit{background:#f2c04814}
#runTools input{font:inherit;color:var(--ink);background:#120e22;border:1px solid #f2c04844;border-radius:6px;padding:2px 6px;width:250px;user-select:text;-webkit-user-select:text}
#tuneBadge{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:12;display:none;background:#140c06d0;border:1px solid #ffb04a88;border-radius:10px;padding:3px 10px;font-size:12px;color:var(--ink);pointer-events:none;white-space:nowrap}
#tuneBadge.show{display:block}#tuneBadge b{color:#ffb04a}
`;
  document.head.appendChild(css);
  const el = document.createElement('div'); el.id = 'runTools';
  el.innerHTML = '<h3>Playtest tools</h3><small>Dev mode · the game is paused · up / down picks, left / right changes, F7 or back closes</small><div id="rtRows"></div>';
  document.body.appendChild(el);
  const b = document.createElement('div'); b.id = 'tuneBadge'; ($('hud') || document.body).appendChild(b);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', (e) => {
    if (G.mode !== 'tools' || e.target.id === 'rtName') return;
    const r = e.target.closest('.rt'); if (!r) return;
    act(+r.dataset.i, +(e.target.closest('[data-step]')?.dataset.step || 0));
  });
  el.addEventListener('input', (e) => { if (e.target.id === 'rtName') ui.name = e.target.value; });
  addEventListener('keydown', (e) => {
    if (e.code === 'F7' && DEV && G.mode === 'tools') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    if (!typing() || G.mode !== 'tools') return;
    e.stopImmediatePropagation(); // letters go into the name, not into the game
    if (e.code === 'Enter') { store(); e.target.blur(); render(); } else if (e.code === 'Escape') e.target.blur();
  }, true);
  window.__tools = { open: openRunTools, close, knob: setKnob, omens: setOmens, shipped: asShipped, tune: () => G.run?.tune || null, value, checkpoints: checkpointList, restart: (L) => host.restart(L), save: (n) => { ui.name = n || ''; store(); }, addSection: addToolSection };
}
