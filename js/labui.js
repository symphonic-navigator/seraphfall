// The Balancing Lab's editor (ADR 0035): characters on the left, the situation with its arena map in the
// middle, the selected foe, elite templates and the last result on the right. The fight logic lives in lab.js;
// this file is only the screen around it. Mouse and keyboard; the editor is a tool, not a game menu.
import { G } from './state.js';
import {
  LAB, BOT_SKILL, catalogue, listLib, getLib, putLib, deleteLib, exportLib, importLib, defaultCharacter, defaultSituation,
  typicalGear, characterFromSave, startFight, abortFight, fightLog, currentFight, labFrame, runFight, setupFight, labApi, randomSeed, initLabHost,
  aggregate, samePowerCharacters, resolveExperiment,
} from './lab.js';
import { KNOBS, KNOB_GROUPS, knobLabel, experimentRows, experimentSummary, restoreRunExperiment, runExperiment } from './tuning.js';
import { WEAPONS, SLOT_KINDS, GEMS, GEM_TIERS, LEVEL_CHOICES, HEROES, HERO_ORDER, PATHS, SKINS, ENEMIES, MAX_CHAR_LEVEL, MAX_LEVEL, DIFFICULTIES, SCHOOL_NAME, scaleFor, SHIELD_ARMOR, MAX_GEM_TIER, threat } from './data.js';
import { AFFIXES } from './elites.js';
import { MODIFIERS } from './modifiers.js';
import { UNIQUES, UNIQUE_IDS, uniquesFor } from './uniques.js';
import { listSlots } from './save.js';
import { In } from './input.js';
import { show, toast } from './ui.js';
import { CL } from './combatlog.js';
import { gearSheet, gemStudy, SIM_COLOURS, SIM_TARGETS } from './gearsim.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;
const TYPE_COLOR = { swarmer: '#c8a060', warrior: '#e0d8c8', caster: '#7ac8ff', brute: '#a0b060', shade: '#b090e0' };
const PATH_COLOR = { sword: '#e2475a', bow: '#46c06a', magic: '#5b8cff' };
const GEAR_SLOTS = ['main', 'off', 'armor', 'ring1', 'ring2', 'amulet'];

let host = null;
const ui = {
  open: false, ch: null, chName: '', sit: null, sitName: '', sel: -1, tool: 'place', placeType: 'warrior', placeSkin: '', placeElite: '', placeUnique: '',
  seed: 1, skill: 'average', maxTime: LAB.maxTime, speed: 1, batch: 10, last: null, batchRes: null, drag: null, preview: false, dirty: { ch: false, sit: false, exp: false },
  // the experiment editor (js/tuning.js): open, the experiment being edited, which knobs are listed; cmp: the last comparison
  expOpen: false, exp: { note: '', knobs: {} },
  // the gear simulator (js/gearsim.js): target of the sheet, the gem study view and its settings
  simTarget: 'neutral', gemOpen: false, gemTier: 3, gemScope: 'paths', gemLeg: false, expName: '', expGroup: 'Blade', expFilter: '', expOnly: false, cmp: null, busy: false,
};

// ---------------------------------------------------------------- setup
export function initLab(h) {
  host = h; initLabHost(h);
  injectDom();
  ui.ch = getLib('characters', 'Blade L1 starter') || defaultCharacter('sword'); ui.chName = 'Blade L1 starter';
  ui.sit = getLib('situations', 'Depth 1 forest pack') || defaultSituation(); ui.sitName = 'Depth 1 forest pack';
  const api = labApi({ refresh: () => { ui.last = fightLog(); if (ui.open) renderAll(); }, startOnScreen });
  window.__lab = {
    ...api,
    ready: () => host.ready().then(() => true),
    open: () => { openLab(); return true; },
    close: () => { closeLab(); return true; },
    run: (spec) => { if (!ui.open) openLab(); const log = api.run(spec); ui.last = log; renderAll(); return log; },
    runSeeds: (spec, seeds) => { if (!ui.open) openLab(); const r = api.runSeeds(spec, seeds); renderAll(); return r; },
    // the gear simulator (js/gearsim.js, ADR 0051): a character's sheet and the gem study
    gearSheet: (ch) => gearSheet(typeof ch === 'string' ? getLib('characters', ch) : ch || ui.ch),
    gemStudy: (ch, t = 1, o) => gemStudy(typeof ch === 'string' ? getLib('characters', ch) : ch || ui.ch, t, o),
    // the editor's current character / situation (unsaved edits included)
    editing: () => ({ character: clone(ui.ch), characterName: ui.chName, situation: clone(ui.sit), situationName: ui.sitName, seed: ui.seed, bot: { skill: ui.skill } }),
  };
}

export function openLab(o = {}) {
  for (const id of ['title', 'slots', 'classSel', 'dead', 'win', 'pause', 'inv', 'debug']) { const el = $(id); if (el) show(id, false); }
  ui.open = true; G.lab = { open: true }; G.mode = 'lab';
  $('lab').classList.add('show');
  $('hud').classList.remove('show');
  preview(false);
  if (o.experiments) openExp();
  $('expBadge')?.classList.remove('show');
  renderAll();
}
function closeLab() {
  abortFight();
  CL.on = false;
  ui.open = false; G.lab = null; ui.expOpen = false;
  ui.gemOpen = false;
  $('lab').classList.remove('show', 'expmode', 'gemmode'); $('labBar').classList.remove('show');
  host.teardown();
  restoreRunExperiment();
  showRunExperiment();
  host.openTitle();
}
// the badge that says a run plays with an experiment (debug menu)
export function showRunExperiment() {
  const b = $('expBadge'), e = runExperiment(); if (!b) return;
  b.textContent = e ? `⚗ Experiment: ${e.name}` : ''; b.title = e ? experimentSummary(e) : '';
  b.classList.toggle('show', !!e && !ui.open);
}

// ---------------------------------------------------------------- per frame (main.js loop)
export function labTick(rawDt) {
  if (G.mode === 'lab') {
    if (ui.preview && (In.pressed.pause || In.pressed.confirm || In.pressed.back)) { ui.preview = false; $('lab').classList.add('show'); $('labBar').classList.remove('show'); $('hud').classList.remove('show'); }
    return;
  }
  const f = currentFight();
  if (!f || f.ended) { G.mode = 'lab'; return; }
  if (In.pressed.pause) abortFight();
  else labFrame(rawDt);
  const p = G.player;
  $('labBarText').textContent = `${f.driver === 'human' ? 'Your fight' : f.driver === 'bot' ? `Bot (${f.bot.skillName})` : 'Replay'} · seed ${f.seed} · ${f.t.toFixed(1)} s · life ${Math.ceil(p.hp)} / ${p.stats.maxHp} · foes left ${G.enemies.filter((e) => !e.dead).length}`;
  if (f.ended) finishOnScreen(f);
}
function startOnScreen(spec) {
  const f = startFight(spec);
  ui.preview = false;
  $('lab').classList.remove('show'); $('labBar').classList.add('show'); $('hud').classList.add('show');
  return { seed: f.seed, driver: f.driver };
}
function finishOnScreen(f) {
  G.mode = 'lab';
  ui.last = fightLog(f);
  $('labBar').classList.remove('show'); $('hud').classList.remove('show');
  $('lab').classList.add('show');
  toast(`Lab fight: ${f.outcome} after ${f.t.toFixed(1)} s`, f.outcome === 'victory' ? 'gold' : 'warn');
  renderAll();
}
// build the current setup on screen without fighting; `look` hides the editor to look at it
function preview(look = true) {
  try { setupFight(spec()); } catch (e) { toast(String(e.message || e), 'warn'); return; }
  G.mode = 'lab';
  if (look) { ui.preview = true; $('lab').classList.remove('show'); $('labBar').classList.add('show'); $('hud').classList.add('show'); $('labBarText').textContent = 'Arena preview · Esc or Enter returns to the editor'; }
}
const spec = (driver) => ({ character: ui.ch, situation: ui.sit, seed: ui.seed, driver, bot: { skill: ui.skill }, maxTime: ui.maxTime, speed: ui.speed, name: `${ui.chName || 'character'} vs ${ui.sitName || 'situation'}` });

// ---------------------------------------------------------------- DOM
function injectDom() {
  const css = document.createElement('style');
  css.textContent = `
#lab{position:fixed;inset:0;z-index:24;display:none;background:linear-gradient(180deg,#0b0810f0,#0b0810e6);color:var(--ink);font-size:14px;text-align:left;padding:10px 12px;flex-direction:column;gap:8px}
#lab.show{display:flex}
#lab h3{font-family:Cinzel,serif;color:var(--gold2);font-size:16px;margin:0 0 6px}
#lab h4{font-family:Cinzel,serif;color:var(--gold);font-size:13px;margin:10px 0 4px}
#lab .lbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
#lab .cols{flex:1;min-height:0;display:grid;grid-template-columns:minmax(330px,1fr) minmax(420px,1.5fr) minmax(320px,1fr);gap:10px}
#lab .col{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px;overflow:auto;min-height:0}
#lab button{font:inherit;font-weight:700;color:var(--ink);background:#2a2040;border:1px solid #f2c04866;border-radius:8px;padding:4px 9px;cursor:pointer}
#lab button:hover{border-color:var(--gold2);color:var(--gold2)}
#lab button.go{background:#5a3a10;border-color:var(--gold)}
#lab button.danger{border-color:#ff7a7a88}
#lab button:disabled{opacity:.4;cursor:default}
#lab input,#lab select{font:inherit;color:var(--ink);background:#120e22;border:1px solid #f2c04844;border-radius:6px;padding:2px 4px;user-select:text;-webkit-user-select:text}
#lab input[type=number]{width:58px}
#lab input.name{width:170px}
#lab label{white-space:nowrap}
#lab .row{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin:4px 0}
#lab .muted{opacity:.65}
#lab .title{font-family:Cinzel,serif;font-size:20px;color:var(--gold2);margin-right:8px}
#lab table{border-collapse:collapse;width:100%;font-size:13px}
#lab td,#lab th{padding:2px 4px;border-bottom:1px solid #ffffff14;text-align:left}
#lab th{color:var(--gold);font-weight:700}
#lab .gear td{white-space:nowrap}
#lab .chips{display:flex;flex-wrap:wrap;gap:4px}
#lab .chips label{background:#ffffff0d;border-radius:6px;padding:1px 6px}
#lab .curse{color:#ff9a8a}#lab .boon{color:#8affa0}#lab .mixed{color:#ffd27a}
#lab canvas{width:100%;background:#120e1a;border-radius:8px;cursor:crosshair;display:block}
#lab .out{font-family:Cinzel,serif;font-size:20px}
#lab .victory{color:#8affa0}#lab .death{color:#ff7a7a}#lab .timeout,#lab .aborted{color:#ffd27a}
#lab .dirty::after{content:' •';color:var(--gold)}
#lab .exp{flex:1;min-height:0;display:none;grid-template-columns:minmax(300px,1fr) 2.4fr;gap:10px}
#lab.expmode .exp{display:grid}
#lab.expmode .cols{display:none}
#lab .gems{flex:1;min-height:0;display:none;overflow:auto}
#lab.gemmode .gems{display:block}
#lab.gemmode .cols{display:none}
#lab .sheet td:first-child{opacity:.75}
#lab .sheet b{color:var(--gold2)}
#lab .study td{vertical-align:top;font-size:12px}
#lab .study td.best{background:#f2c04822}
#lab .study .dps{color:#ffb070}#lab .study .ehp{color:#8ad0ff}#lab .study .sus{color:#8affa0}#lab .study .mana{color:#9ab8ff}#lab .study .mob{color:#ffe08a}
#lab .gemdot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;vertical-align:middle}
#lab .knobs td{white-space:nowrap}
#lab .knobs tr.chg{background:#f2c04818}
#lab .up{color:#8affa0}#lab .down{color:#ff9a8a}
#lab .tabs{display:flex;flex-wrap:wrap;gap:4px}
#lab .tabs button.on{background:#5a3a10;border-color:var(--gold)}
#expBadge{position:fixed;top:104px;left:18px;z-index:22;display:none;background:#5a3a10e0;border:1px solid var(--gold);border-radius:10px;padding:4px 10px;font-size:13px;color:var(--gold2)}
#expBadge.show{display:block}
#labBar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:23;display:none;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:6px 14px;font-size:14px}
#labBar.show{display:block}
`;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.id = 'lab';
  el.innerHTML = `
<div class="lbar">
  <span class="title">Balancing Lab</span>
  <button class="go" data-a="human" title="You fight it: keyboard or gamepad as in the game. Esc ends the fight.">▶ Fight it yourself</button>
  <button class="go" data-a="bot" title="Watch the bot fight it in real time">🤖 Watch the bot</button>
  <button class="go" data-a="instant" title="The bot fights it at once, without drawing">⚡ Bot, instant</button>
  <button data-a="batch" title="The bot fights it once per seed, from the seed below on">∑ Bot × <input type="number" id="labBatch" min="2" max="200" value="10"> seeds</button>
  <button data-a="replay" id="labReplayBtn" title="Run your last own fight again with the same inputs (after a balance change it may go differently)">↻ Replay my inputs</button>
  <button data-a="look" title="Build the arena and look at it">👁 Look at it</button>
  <button data-a="expOpen" title="Experimental builds: change tuning numbers (+20 %, -20 % ...) without touching the game as it ships">⚗ Experiments</button>
  <button data-a="cmpExp" title="The bot fights it with and without the character's experiment, once per seed">⇄ With/without</button>
  <button data-a="gemOpen" title="Gear simulator: what every gem colour adds in each socket, for this character or all three paths">💎 Gem study</button>
  <button data-a="cmpPaths" title="A Blade, a Hunter and a Mystic of the same level and gear level fight it, once per seed">⚔ 3 paths</button>
  <label>Seed <input type="number" id="labSeed" min="0" step="1"></label><button data-a="dice" title="New random seed">🎲</button>
  <label>Bot <select id="labSkill">${Object.keys(BOT_SKILL).map((k) => opt(k, k)).join('')}</select></label>
  <label>Speed <select id="labSpeed">${[0.5, 1, 2, 4].map((v) => opt(v, `${v}×`, v === 1)).join('')}</select></label>
  <label>Max <input type="number" id="labMax" min="5" max="1800"> s</label>
  <span style="flex:1"></span>
  <button data-a="libExport" title="Download every character, situation and elite template as JSON">⇩ Library</button>
  <button data-a="libImport" title="Add characters, situations and templates from a JSON file">⇧ Library</button>
  <input type="file" id="labFile" accept=".json,application/json" style="display:none">
  <button class="danger" data-a="close">✕ Close lab</button>
</div>
<div class="cols">
  <div class="col" id="labChar"></div>
  <div class="col" id="labSit"></div>
  <div class="col" id="labSide"></div>
</div>
<div class="gems col" id="labGems"></div>
<div class="exp" id="labExp"><div class="col" id="labExpList"></div><div class="col" id="labExpKnobs"></div></div>`;
  document.body.appendChild(el);
  const badge = document.createElement('div'); badge.id = 'expBadge'; document.body.appendChild(badge);
  const bar = document.createElement('div'); bar.id = 'labBar'; bar.innerHTML = '<span id="labBarText"></span> · <span class="muted">Esc ends</span>';
  document.body.appendChild(bar);
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('contextmenu', (e) => { if (e.target.id === 'labMap') e.preventDefault(); });
  $('labFile').addEventListener('change', onImport);
  addEventListener('keydown', (e) => {
    if (!ui.open || G.mode !== 'lab' || ui.preview || e.target.closest?.('input,select,textarea')) return;
    if ((e.code === 'Delete' || e.code === 'Backspace') && ui.sel >= 0) { ui.sit.foes.splice(ui.sel, 1); ui.sel = -1; dirty('sit'); renderSit(); renderSide(); }
  });
  addEventListener('resize', () => { if (ui.open) drawMap(); });
}

// ---------------------------------------------------------------- rendering
function renderAll() {
  if (!ui.open) return;
  $('labSeed').value = ui.seed; $('labSkill').value = ui.skill; $('labMax').value = ui.maxTime; $('labSpeed').value = ui.speed; $('labBatch').value = ui.batch;
  $('labReplayBtn').disabled = !(ui.last?.inputs?.length);
  renderChar(); renderSit(); renderSide();
  if (ui.expOpen) renderExp();
  if (ui.gemOpen) renderGems();
}
function dirty(k) { ui.dirty[k] = true; }

const gemOptions = (cur) => {
  let s = opt('', '—', !cur);
  const key = cur ? (cur.c2 ? `${cur.c}+${cur.c2}:${cur.t}` : `${cur.c}:${cur.t}`) : '';
  if (cur?.c2) s += opt(key, `Legendary ${GEMS[cur.c]?.name}-${GEMS[cur.c2]?.name} ${GEM_TIERS[cur.t - 1]}`, true);
  for (const c of SIM_COLOURS) for (let t = 1; t <= MAX_GEM_TIER; t++) s += opt(`${c}:${t}`, `${GEMS[c].name} ${['I', 'II', 'III', 'IV', 'V', 'VI'][t - 1]}`, key === `${c}:${t}`);
  return s;
};
const parseGem = (v) => { if (!v) return null; const [cs, t] = v.split(':'); const [c, c2] = cs.split('+'); return c2 ? { c, c2, t: +t } : { c, t: +t }; };
const SOCKETS = { main: 1, off: 2, armor: 3 };
// a raw game item (from a save) as an editable gear spec, with its roll worked back from its numbers
function specFromItem(slot, it) {
  const gems = (it.gems || []).map((g) => (g ? (g.gem2 ? { c: g.gem, c2: g.gem2, t: g.t } : { c: g.gem, t: g.t }) : null));
  const il = it.il || 1, sc = scaleFor(il);
  if (slot === 'armor') return { il, roll: +(it.armor / (12 * sc)).toFixed(3), gems };
  if (slot === 'main' || slot === 'off') {
    const w = WEAPONS[it.kind];
    const roll = it.kind === 'shield' ? it.armor / (SHIELD_ARMOR * sc) : it.power ? it.power / (8 + 3 * il) : it.dmg / (w.base * sc);
    return { kind: it.kind, il, roll: +roll.toFixed(3), gems };
  }
  return { kind: it.kind, school: it.school, il, roll: +(it.power / (it.kind === 'ring' ? 6 + 2.5 * il : 10 + 4 * il)).toFixed(3) };
}
function itemText(it) {
  const stat = it.dmg ? `${it.dmg} dmg` : it.armor ? `${it.armor} armor` : it.power ? `+${it.power}%` : '';
  const gems = (it.gems || []).filter(Boolean).map((g) => g.name).join(', ');
  return `${it.name} · ${stat} · il ${it.il}${gems ? ` · ${gems}` : ''}`;
}

function renderChar() {
  const c = ui.ch, path = c.path, choices = LEVEL_CHOICES[path];
  const used = choices.reduce((s, x) => s + (+c.picks?.[x.id] || 0), 0);
  const slotsList = listSlots().filter((x) => x.s);
  const gearRow = (slot) => {
    const g = c.gear?.[slot];
    const label = { main: 'Weapon', off: 'Off hand', armor: 'Armor', ring1: 'Ring', ring2: 'Ring', amulet: 'Amulet' }[slot];
    if (g?.item) return `<tr><td>${label}</td><td colspan="4" title="Exact item from a save">${esc(itemText(g.item))} <button data-a="unraw" data-slot="${slot}" title="Make it editable (keeps its numbers as a roll)">✎</button></td></tr>`;
    if (slot === 'main' || slot === 'off' || slot === 'armor') {
      const kinds = slot === 'armor' ? null : SLOT_KINDS[slot][path];
      const kind = kinds ? (kinds.includes(g?.kind) ? g.kind : kinds[0]) : null;
      const gems = Array.from({ length: SOCKETS[slot] }, (_, i) => `<select data-f="gem" data-slot="${slot}" data-i="${i}">${gemOptions(g?.gems?.[i])}</select>`).join(' ');
      return `<tr><td>${label}</td><td>${kinds ? `<select data-f="kind" data-slot="${slot}">${kinds.map((k) => opt(k, k, k === kind)).join('')}</select>` : ''}</td>
        <td>il <input type="number" data-f="il" data-slot="${slot}" min="1" max="40" value="${g?.il ?? 1}"></td>
        <td>roll <input type="number" data-f="roll" data-slot="${slot}" min="0.5" max="1.5" step="0.01" value="${g?.roll ?? 1}"></td><td>${gems}</td></tr>`;
    }
    return `<tr><td>${label}</td><td><select data-f="school" data-slot="${slot}">${opt('', '— none', !g)}${Object.keys(SCHOOL_NAME).map((k) => opt(k, PATHS[k].name, g?.school === k)).join('')}</select></td>
      <td>il <input type="number" data-f="il" data-slot="${slot}" min="1" max="40" value="${g?.il ?? 1}" ${g ? '' : 'disabled'}></td>
      <td>roll <input type="number" data-f="roll" data-slot="${slot}" min="0.5" max="1.5" step="0.01" value="${g?.roll ?? 1}" ${g ? '' : 'disabled'}></td><td></td></tr>`;
  };
  $('labChar').innerHTML = `
<h3 class="${ui.dirty.ch ? 'dirty' : ''}">Character</h3>
<div class="row"><select id="labChLoad">${opt('', 'Load…', true)}${listLib('characters').map((n) => opt(n, n)).join('')}</select>
  <input class="name" id="labChName" placeholder="name" value="${esc(ui.chName)}"><button data-a="chSave">Save</button><button class="danger" data-a="chDel">Delete</button></div>
<div class="row"><select id="labChSlot">${opt('', slotsList.length ? 'From a save slot…' : 'No saved runs', true)}${slotsList.map((x) => opt(x.slot, `Slot ${x.slot}: ${x.s.player.hero || x.s.player.path} L${x.s.player.lvl} (depth ${x.s.level})`)).join('')}</select>
  <button data-a="chNew" title="A fresh level-1 hero of this path">New</button></div>
<div class="row"><label>Path <select data-f="path">${Object.keys(PATHS).map((k) => opt(k, PATHS[k].name, k === path)).join('')}</select></label>
  <label>Hero <select data-f="hero">${HERO_ORDER.filter((h) => HEROES[h].path === path).map((h) => opt(h, HEROES[h].name.replace(/^The /, ''), h === c.hero)).join('')}</select></label>
  <label>Level <select data-f="lvl">${Array.from({ length: MAX_CHAR_LEVEL }, (_, i) => opt(i + 1, i + 1, i + 1 === +c.lvl)).join('')}</select></label></div>
<div class="row">${choices.map((x) => `<label title="${esc(x.text)}">${esc(x.name)} <input type="number" data-f="pick" data-k="${x.id}" min="0" max="20" value="${+c.picks?.[x.id] || 0}"></label>`).join('')}
  <span class="${used === c.lvl - 1 ? 'muted' : 'curse'}">${used} of ${c.lvl - 1} picks</span></div>
<div class="row"><label title="An experimental build: this character fights with these tuning changes (⚗ Experiments edits them)">Build <select data-f="experiment">${opt('', '— as the game ships', !c.experiment)}${listLib('experiments').map((n) => opt(n, `⚗ ${n}`, n === c.experiment)).join('')}${c.experiment && !getLib('experiments', c.experiment) ? opt(c.experiment, `⚗ ${c.experiment} (missing)`, true) : ''}</select></label>
  ${c.experiment ? `<button data-a="expEditCh" title="Open this experiment">⚗ edit</button><span class="muted">${esc(expLine(c.experiment))}</span>` : ''}</div>
<div class="row"><label>Life <input type="number" data-f="life" min="1" max="100" value="${Math.round((c.life ?? 1) * 100)}">%</label>
  <label>Mana <input type="number" data-f="mana" min="0" max="100" value="${Math.round((c.mana ?? 1) * 100)}">%</label></div>
<h4>Gear</h4>
<div class="row"><button data-a="typical" title="Item level of that depth, average rolls, rings and amulet of the path">Typical gear for depth</button>
  <select id="labTypDepth">${Array.from({ length: 24 }, (_, i) => opt(i + 1, i + 1, i + 1 === 1)).join('')}</select>
  <label>gems <select id="labTypGem">${opt(0, 'none', true)}${GEM_TIERS.map((n, i) => opt(i + 1, n)).join('')}</select></label></div>
<table class="gear">${GEAR_SLOTS.map(gearRow).join('')}</table>
<p class="muted">Item level 1 to 8 is Normal depth 1 to 8; Nightmare adds 8, Judgement 16. Roll 0.9 to 1.18 is the spread of drops (1.14+ is a top roll). Life and mana are what the hero starts the fight with.</p>
${sheetHtml()}`;
}

// ---------------------------------------------------------------- gear simulator (js/gearsim.js, ADR 0051)
const targetSelect = () => `<select id="simTarget">${Object.entries(SIM_TARGETS).map(([k, t]) => opt(k, `${t.name}${k === 'neutral' ? '' : ` (phys ×${+t.phys.toFixed(2)}, mythic ×${t.myth})`}`, k === ui.simTarget)).join('')}</select>`;
function sheetHtml() {
  let sh;
  try { sh = gearSheet(ui.ch, { target: ui.simTarget }); } catch (e) { return `<p class="curse">Gear sheet: ${esc(e.message || e)}</p>`; }
  const row = (k, v, tip = '') => `<tr title="${esc(tip)}"><td>${k}</td><td>${v}</td></tr>`;
  return `<h4>Gear sheet</h4>
<div class="row"><label>vs ${targetSelect()}</label><button data-a="gemOpen">💎 Gem study</button></div>
<table class="sheet">
${row('DPS (rotation)', `<b>${sh.dps}</b>`, 'one target, always in reach: basic attack plus skills on cooldown as far as the mana lasts')}
${row('DPS (basic attack only)', `${sh.basicDps} · ${esc(sh.basic.name)}: ${esc(sh.basic.detail)}`)}
${row('Alpha strike', `<b>${sh.alpha}</b> · ${esc(sh.alphaName)} · crit <b>${sh.critAlpha}</b>`, 'the hardest single blow')}
${sh.skills.map((k) => row(esc(k.name), `hit ${k.hit}${k.pack ? ` (pack ${k.pack})` : ''} · ${k.skip ? '<span class="muted">not used: on one target the basic attack deals more in that time</span>' : `${k.perMin}/min ${k.onCd ? 'on cooldown' : '<span class="curse">mana-limited</span>'}`} · ${k.dps} DPS · ${k.cost} mana, ${k.cd} s`)).join('')}
${sh.momentum ? row('Momentum uptime', `+${Math.round(sh.momentum * 100)} % weapon damage on average`) : ''}
${row('Life · armor', `${sh.life} · ${sh.armor} (${Math.round(sh.dr * 100)} % less damage)`)}
${row('Effective life', `<b>${sh.ehp}</b>`, 'life / (1 - armor reduction)')}
${row('Sustain', `${sh.sustain} life/s (regen ${sh.regen}, life steal ${sh.steal}) · heal ${sh.heal} every ${sh.healCd} s for ${sh.healCost} mana`)}
${row('Mana', `${sh.mana} · income ${sh.manaIn}/s (regen ${sh.manaRegen}${sh.manaOnHit ? `, ${sh.manaOnHit} per hit` : ''})${sh.manaSpare > 0.05 ? ` · ${sh.manaSpare}/s spare` : ''}`)}
${row('Speed · roll', `${sh.speed} m/s · roll every ${sh.dodgeCd} s`)}
${row('Multipliers', `weapon ×${sh.mul.weapon} · magic ×${sh.mul.magic} · attack speed ×${sh.atkSpd}${sh.mythic ? ` · mythic +${Math.round(sh.mythic * 100)} %` : ''} · crit ${+(sh.critChance * 100).toFixed(1)} % × ${sh.critMul} (avg ×${sh.critAvg})${sh.lifesteal ? ` · life steal ${Math.round(sh.lifesteal * 100)} %` : ''}${sh.spellSteal ? ` · spell steal ${Math.round(sh.spellSteal * 100)} %` : ''} · Resonance ${sh.resonance}/3`)}
</table>
<p class="muted">${sh.notes.map(esc).join(' ')} Mana from drops and orbs is not counted.</p>`;
}
const GEM_PAIRS = SIM_COLOURS.flatMap((a, i) => SIM_COLOURS.slice(i + 1).map((b) => [a, b]));
const gemLabel = (g) => `<span class="gemdot" style="background:${GEMS[g.c].css}"></span>${g.c2 ? `<span class="gemdot" style="background:${GEMS[g.c2].css}"></span>${esc(GEMS[g.c].name)}-${esc(GEMS[g.c2].name)}` : esc(GEMS[g.c].name)}`;
// one study cell: every effect the gem has there, by kind
function studyCell(d) {
  const parts = [];
  if (d.dps) parts.push(`<span class="dps">${d.dps > 0 ? '+' : ''}${d.dps} % DPS</span>${d.alpha ? ` <span class="muted">(alpha ${d.alpha > 0 ? '+' : ''}${d.alpha} %)</span>` : ''}`);
  if (d.ehp) parts.push(`<span class="ehp">+${d.ehp} % eff. life</span>`);
  if (d.sustain) parts.push(`<span class="sus">+${d.sustain} life/s</span>`);
  if (d.manaIn) parts.push(`<span class="mana">+${d.manaIn} mana/s</span>`);
  if (d.dodge || d.speed) parts.push(`<span class="mob">${d.dodge ? `+${d.dodge} % rolls` : ''}${d.dodge && d.speed ? ' · ' : ''}${d.speed ? `+${d.speed} % speed` : ''}</span>`);
  return parts.join('<br>') || '<span class="muted">nothing</span>';
}
function renderGems() {
  if (!ui.gemOpen) return;
  const colours = ui.gemLeg ? [...SIM_COLOURS, ...GEM_PAIRS] : SIM_COLOURS;
  // all three paths: typical gear of the character's item level with no gems, so each cell is that gem alone
  const bare = (c) => { for (const g of Object.values(c.gear)) if (g && !g.item) g.gems = []; return c; };
  const chars = ui.gemScope === 'paths' ? Object.fromEntries(Object.entries(samePowerCharacters(ui.ch)).map(([k, c]) => [k, bare(c)])) : { [ui.ch.path]: ui.ch };
  let body = '';
  for (const [path, ch] of Object.entries(chars)) {
    let st;
    try { st = gemStudy(ch, ui.gemTier, { colours, target: ui.simTarget }); } catch (e) { body += `<p class="curse">${esc(PATHS[path].name)}: ${esc(e.message || e)}</p>`; continue; }
    const best = st.groups.map((g) => Math.max(...g.rows.map((r) => r.d.dps)));
    body += `<h4 style="color:${PATH_COLOR[path]}">${esc(PATHS[path].name)} · level ${st.base.lvl} · DPS ${st.base.dps} · alpha ${st.base.alpha} · effective life ${st.base.ehp}</h4>
<table class="study"><tr><th>Gem (${GEM_TIERS[ui.gemTier - 1]})</th>${st.groups.map((g) => `<th>${esc(g.label)} ×${g.n} <span class="muted">(${g.id === 'off' ? esc(ch.gear.off?.kind || ch.gear.off?.item?.kind || '') : 'all sockets'}, empty: ${g.empty.dps} DPS)</span></th>`).join('')}</tr>
${colours.map((_, i) => `<tr><td>${gemLabel(st.groups[0].rows[i].gem)}</td>${st.groups.map((g, j) => `<td class="${g.rows[i].d.dps > 0 && g.rows[i].d.dps === best[j] ? 'best' : ''}">${studyCell(g.rows[i].d)}</td>`).join('')}</tr>`).join('')}
</table>`;
  }
  $('labGems').innerHTML = `
<div class="row"><h3 style="margin:0">💎 Gem study</h3>
  <label>Tier <select id="gemTier">${GEM_TIERS.map((n, i) => opt(i + 1, `${['I', 'II', 'III', 'IV', 'V', 'VI'][i]} ${n}`, i + 1 === ui.gemTier)).join('')}</select></label>
  <label>For <select id="gemScope">${opt('paths', 'all three paths (same level and gear level)', ui.gemScope === 'paths')}${opt('char', `${ui.chName || 'the character'} as built`, ui.gemScope === 'char')}</select></label>
  <label>vs ${targetSelect()}</label>
  <label><input type="checkbox" id="gemLeg" ${ui.gemLeg ? 'checked' : ''}> legendary pairs</label>
  <button data-a="gemClose">✕ Back to the editor</button></div>
<p class="muted">Each cell: every socket of that piece filled with that gem, the rest of the gear as it is, against the piece left empty. DPS is the rotation on one target (basic attack plus skills as far as the mana lasts). The gold cell is the biggest DPS gain of a column. "All three paths" builds a Blade, Hunter and Mystic at the level and item level of the character on the left (typical gear, no gems). The character's experiment counts.</p>
${body}`;
}

function renderSit() {
  const s = ui.sit, a = s.arena;
  const cat = catalogue();
  const sel = ui.sel >= 0 ? s.foes[ui.sel] : null;
  $('labSit').innerHTML = `
<h3 class="${ui.dirty.sit ? 'dirty' : ''}">Situation</h3>
<div class="row"><select id="labSitLoad">${opt('', 'Load…', true)}${listLib('situations').map((n) => opt(n, n)).join('')}</select>
  <input class="name" id="labSitName" placeholder="name" value="${esc(ui.sitName)}"><button data-a="sitSave">Save</button><button class="danger" data-a="sitDel">Delete</button><button data-a="sitNew">New</button></div>
<div class="row"><label>Arena <input type="number" data-s="w" min="8" max="100" value="${a.w}"> × <input type="number" data-s="h" min="8" max="100" value="${a.h}"></label>
  <label>Biome <select data-s="biome">${cat.biomes.map((b) => opt(b, b, b === a.biome)).join('')}</select></label>
  <label title="Foes fight at this depth's threat (life and damage); also sets the spell power of non-Mystics">Depth <select data-s="depth">${Array.from({ length: MAX_LEVEL }, (_, i) => opt(i + 1, `${i + 1} (threat ${threat(i + 1)})`, i + 1 === +s.depth)).join('')}</select></label>
  <label>Difficulty <select data-s="tier">${DIFFICULTIES.map((d, i) => opt(i, d.name, i === +s.tier)).join('')}</select></label></div>
<div class="row"><label title="All at once: every foe attacks from the first moment. On sight: they notice the hero as in the game.">Foes wake <select data-s="wake">${opt('all', 'all at once', s.wake !== 'sight')}${opt('sight', 'on sight', s.wake === 'sight')}</select></label>
  <label title="Life and mana orbs (and loot) drop from kills, as in the game"><input type="checkbox" data-s="drops" ${s.drops !== false ? 'checked' : ''}> orbs drop</label></div>
<div class="chips">${Object.entries(MODIFIERS).map(([k, m]) => `<label class="${m.kind}" title="${esc(m.desc)}${m.biome ? ` Only in ${m.biome}.` : ''}"><input type="checkbox" data-s="omen" value="${k}" ${s.omens?.includes(k) ? 'checked' : ''}> ${m.icon} ${esc(m.name)}</label>`).join('')}</div>
<div class="row" style="margin-top:6px"><b>Click:</b>
  ${[['place', 'place foe'], ['pillar', 'pillar'], ['hero', 'hero']].map(([k, l]) => `<label><input type="radio" name="labTool" data-f="tool" value="${k}" ${ui.tool === k ? 'checked' : ''}> ${l}</label>`).join('')}
  <select id="labPlaceType">${Object.keys(ENEMIES).map((t) => opt(t, `${t} (${SKINS[ui.placeSkin || a.biome]?.[t]?.[0] || t})`, t === ui.placeType)).join('')}</select>
  <select id="labPlaceSkin">${opt('', 'arena skin', !ui.placeSkin)}${cat.biomes.map((b) => opt(b, `${b} skin`, b === ui.placeSkin)).join('')}</select>
  <select id="labPlaceElite">${opt('', 'normal', !ui.placeElite)}${opt('*', 'elite (pick affixes)', ui.placeElite === '*')}${opt('!', 'Uber Elite (key)', ui.placeElite === '!')}${listLib('elites').map((n) => opt(`t:${n}`, `elite: ${n}`, ui.placeElite === `t:${n}`)).join('')}</select>
  <select id="labPlaceUnique" title="Put down a Unique boss instead of a normal foe. The ones for this depth come first; life and damage follow the situation's depth.">${uniqueOptions(ui.placeUnique, +s.depth, 'no Unique')}</select></div>
<canvas id="labMap" height="360"></canvas>
<div class="muted" style="margin:4px 0">Drag to move · right-click or Delete removes · ${s.foes.length} foes${sel ? ` · selected #${ui.sel + 1}` : ''}</div>
<table><tr><th>#</th><th>foe</th><th>at</th><th></th></tr>${s.foes.map((f, i) => `<tr style="${i === ui.sel ? 'background:#f2c04822' : ''}"><td><a href="#" data-a="pick" data-i="${i}">${i + 1}</a></td><td>${esc(foeLabel(f))}</td><td>${(+f.x).toFixed(1)}, ${(+f.z).toFixed(1)}</td><td><button data-a="delFoe" data-i="${i}">✕</button></td></tr>`).join('')}</table>`;
  drawMap();
}
// the bosses made for this depth first, the others below with their own depth
function uniqueOptions(cur, depth, none) {
  const fit = uniquesFor(depth), rest = UNIQUE_IDS.filter((id) => !fit.includes(id)), row = (id) => opt(id, `${UNIQUES[id].name} (D${UNIQUES[id].depth})`, id === cur);
  return (none ? opt('', none, !cur) : '') + (fit.length ? `<optgroup label="Made for depth ${depth}">${fit.map(row).join('')}</optgroup>` : '') + `<optgroup label="${fit.length ? 'Other depths' : 'Unique bosses'}">${rest.map(row).join('')}</optgroup>`;
}
function foeLabel(f) {
  if (UNIQUES[f.unique]) return `Unique: ${UNIQUES[f.unique].name}${f.hp && f.hp !== 1 ? ` · life×${f.hp}` : ''}${f.dmg && f.dmg !== 1 ? ` · dmg×${f.dmg}` : ''}${f.depth ? ` · depth ${f.depth}` : ''}`;
  const skin = f.skin || ui.sit.arena.biome, name = SKINS[skin]?.[f.type]?.[0] || f.type;
  const el = f.elite ? (f.elite.template ? ` · elite “${f.elite.template}”` : ` · elite ${(f.elite.affixes || []).map((k) => AFFIXES[k]?.label || k).join('/')}`) : f.keybearer ? ' · Uber Elite' : '';
  const mul = (f.hp && f.hp !== 1 ? ` · life×${f.hp}` : '') + (f.dmg && f.dmg !== 1 ? ` · dmg×${f.dmg}` : '') + (f.depth ? ` · depth ${f.depth}` : '');
  return `${name}${el}${mul}`;
}

function renderSide() {
  const s = ui.sit, f = ui.sel >= 0 ? s.foes[ui.sel] : null, cat = catalogue();
  let html = '';
  if (f && UNIQUES[f.unique]) {
    const U = UNIQUES[f.unique];
    html += `<h3>Foe #${ui.sel + 1}: Unique</h3>
<div class="row"><label>Boss <select data-e="unique">${uniqueOptions(f.unique, +s.depth)}</select></label>
  <label title="Blank: the situation's depth">Depth <select data-e="depth">${opt('', 'same', !f.depth)}${Array.from({ length: MAX_LEVEL }, (_, i) => opt(i + 1, i + 1, i + 1 === +f.depth)).join('')}</select></label></div>
<div class="row"><label>Life × <input type="number" data-e="hp" min="0.05" max="50" step="0.05" value="${f.hp ?? 1}"></label>
  <label>Damage × <input type="number" data-e="dmg" min="0.05" max="50" step="0.05" value="${f.dmg ?? 1}"></label></div>
<p class="muted">${esc(U.epithet || '')} · made for depth ${U.depth}. One Unique fights at a time; the arena should be at least 15×13. Its other numbers are knobs under Experiments, group “Uniques”.</p>`;
  } else if (f) {
    const aff = f.elite?.template ? (getLib('elites', f.elite.template)?.affixes || []) : f.elite?.affixes || [];
    html += `<h3>Foe #${ui.sel + 1}</h3>
<div class="row"><label>Type <select data-e="type">${Object.keys(ENEMIES).map((t) => opt(t, t, t === f.type)).join('')}</select></label>
  <label>Skin <select data-e="skin">${opt('', 'arena', !f.skin)}${cat.biomes.map((b) => opt(b, b, b === f.skin)).join('')}</select></label>
  <label title="Blank: the situation's depth">Depth <select data-e="depth">${opt('', 'same', !f.depth)}${Array.from({ length: MAX_LEVEL }, (_, i) => opt(i + 1, i + 1, i + 1 === +f.depth)).join('')}</select></label></div>
<div class="row"><label>Life × <input type="number" data-e="hp" min="0.05" max="50" step="0.05" value="${f.hp ?? 1}"></label>
  <label>Damage × <input type="number" data-e="dmg" min="0.05" max="50" step="0.05" value="${f.dmg ?? 1}"></label>
  <label title="Uber Elite: a named elite with one affix more, carrying the key. With 'named elite' ticked it keeps the affixes you pick."><input type="checkbox" data-e="keybearer" ${f.keybearer ? 'checked' : ''}> Uber Elite</label></div>
<div class="row"><label><input type="checkbox" data-e="elite" ${f.elite ? 'checked' : ''}> named elite</label>
  ${f.elite ? `<label>Template <select data-e="template">${opt('', '— own affixes', !f.elite.template)}${listLib('elites').map((n) => opt(n, n, n === f.elite.template)).join('')}</select></label>
  <label>Name <input class="name" data-e="name" placeholder="random" value="${esc(f.elite.name || '')}"></label>` : ''}</div>
${f.elite ? `<div class="chips">${Object.entries(AFFIXES).map(([k, x]) => `<label title="${esc(x.desc)}"><input type="checkbox" data-e="affix" value="${k}" ${aff.includes(k) ? 'checked' : ''} ${f.elite.template ? 'disabled' : ''}> ${esc(x.label)}</label>`).join('')}</div>
<div class="row"><input class="name" id="labTplName" placeholder="template name"><button data-a="tplSave" title="Save these affixes (and this creature) as an elite template">Save as template</button></div>` : ''}`;
  } else html += '<p class="muted">Click a foe on the map to edit it.</p>';
  html += `<h3 style="margin-top:12px">Elite templates</h3><table>${listLib('elites').map((n) => { const t = getLib('elites', n); return `<tr><td><b>${esc(n)}</b></td><td>${(t.affixes || []).map((k) => AFFIXES[k]?.label || k).join(', ')}${t.type ? ` · ${t.type}` : ''}</td><td>${f ? `<button data-a="tplApply" data-n="${esc(n)}" title="Make the selected foe this elite">use</button>` : ''}<button class="danger" data-a="tplDel" data-n="${esc(n)}">✕</button></td></tr>`; }).join('')}</table>`;
  html += renderResult();
  $('labSide').innerHTML = html;
}

function renderResult() {
  const L = ui.last;
  let html = '';
  if (ui.batchRes) {
    const b = ui.batchRes, n = b.runs.length, wins = b.runs.filter((r) => r.outcome === 'victory').length;
    const avg = (k, only) => { const xs = b.runs.filter((r) => !only || r.outcome === only).map((r) => r[k]); return xs.length ? (xs.reduce((a, c) => a + c, 0) / xs.length) : 0; };
    html += `<h3 style="margin-top:12px">Bot × ${n} seeds</h3><div class="row"><span class="out ${wins === n ? 'victory' : wins ? 'timeout' : 'death'}">${wins} / ${n} won</span>
      <span>· avg ${avg('time').toFixed(1)} s · life left ${avg('hp', 'victory').toFixed(0)} (wins) · dealt ${avg('dealt').toFixed(0)} · taken ${avg('taken').toFixed(0)}</span></div>
      <div class="muted">${esc(b.name)} · ${b.skill} · seeds ${b.runs[0].seed}–${b.runs[n - 1].seed}</div>
      <div class="row"><button data-a="batchCopy">Copy results JSON</button></div>`;
  }
  if (ui.cmp) html += renderCompare();
  if (!L?.result) return html;
  const r = L.result;
  const foes = Object.fromEntries((L.foes || []).map((f) => [f.id, f]));
  for (const e of L.events) if (e.k === 'spawn') foes[e.id] = e;
  html += `<h3 style="margin-top:12px">Last fight</h3>
<div class="row"><span class="out ${r.outcome}">${r.outcome}</span><span>after ${r.time} s · ${L.driver}${L.bot ? ` (${L.bot.skill})` : ''} · seed ${L.seed}</span></div>
<div>Hero ${r.hp} / ${r.maxHp} life, ${r.mana} / ${r.maxMana} mana · killed ${r.kills} of ${r.foes}</div>
<div>Dealt ${r.dealt} (${r.dps}/s)${r.omenDealt ? ` + omens ${r.omenDealt}` : ''} · taken ${r.taken} (${r.dtps}/s) · healed ${r.healed}</div>
<div>Clearing ${r.kpm ?? '—'} kills/min · workload ${r.apm ?? '—'} presses/min${L.experiment ? ` · <span class="mixed">⚗ ${esc(L.experiment.name)}</span>` : ''}</div>
<div>Avoided ${r.avoided}${r.escapes ? ` · caster escapes ${r.escapes}` : ''} · blocked ${r.blocked} · parried ${r.parried} · casts ${Object.entries(r.casts).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}</div>
<h4>Foes</h4><table><tr><th>id</th><th>foe</th><th>hit hero</th><th>took</th><th>escaped</th><th>fell</th></tr>
${Object.entries(r.byFoe).map(([id, x]) => `<tr><td>${id}</td><td>${esc(foes[id]?.name || '')}</td><td>${x.dealt} (${x.hits})</td><td>${x.taken}</td><td>${x.escapes || '—'}</td><td>${x.killedAt ?? '—'}</td></tr>`).join('')}</table>
<h4>Hero's skills</h4><table><tr><th>skill</th><th>hits</th><th>damage</th></tr>${Object.entries(r.skills).sort((a, b) => b[1].dmg - a[1].dmg).map(([k, x]) => `<tr><td>${esc(k)}</td><td>${x.hits}</td><td>${x.dmg}</td></tr>`).join('')}</table>
<div class="row" style="margin-top:6px"><button data-a="logDl">⇩ Combat log JSON</button><button data-a="logCopy">Copy log</button><span class="muted">${L.events.length} events</span></div>`;
  return html;
}

// ---------------------------------------------------------------- the arena map
function mapGeom() {
  const cv = $('labMap'); if (!cv) return null;
  const a = ui.sit.arena, w = cv.clientWidth || 600;
  const k = Math.min(w / a.w, 420 / a.h);
  cv.width = Math.round(a.w * k * devicePixelRatio); cv.height = Math.round(a.h * k * devicePixelRatio);
  cv.style.height = `${Math.round(a.h * k)}px`; cv.style.width = `${Math.round(a.w * k)}px`;
  return { cv, k, a };
}
function drawMap() {
  const g = mapGeom(); if (!g) return;
  const { cv, k, a } = g, c = cv.getContext('2d'), d = devicePixelRatio, K = k * d;
  c.clearRect(0, 0, cv.width, cv.height);
  c.fillStyle = { forest: '#1d2a1a', cellar: '#2a2218', hell: '#2e1410', heaven: '#2a2238' }[a.biome] || '#222';
  c.fillRect(0, 0, cv.width, cv.height);
  c.strokeStyle = '#ffffff10'; c.lineWidth = 1;
  for (let x = 0; x <= a.w; x++) { c.beginPath(); c.moveTo(x * K, 0); c.lineTo(x * K, cv.height); c.stroke(); }
  for (let z = 0; z <= a.h; z++) { c.beginPath(); c.moveTo(0, z * K); c.lineTo(cv.width, z * K); c.stroke(); }
  const P = (x) => (x + 0.5) * K;
  c.fillStyle = '#8a7a68';
  for (const [x, z] of a.pillars || []) c.fillRect(x * K + 1, z * K + 1, K - 2, K - 2);
  // hero
  const h = ui.sit.hero;
  c.fillStyle = PATH_COLOR[ui.ch.path] || '#fff';
  c.beginPath(); c.arc(P(h.x), P(h.z), 0.45 * K, 0, 7); c.fill();
  c.fillStyle = '#000'; c.font = `${Math.round(0.6 * K)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('H', P(h.x), P(h.z));
  ui.sit.foes.forEach((f, i) => {
    const U = UNIQUES[f.unique], r = U ? U.r : (ENEMIES[f.type]?.r || 0.4) * (f.elite || f.keybearer ? 1.35 : 1) * (f.keybearer ? 1.12 : 1);
    c.fillStyle = U ? '#ff6a2a' : TYPE_COLOR[f.type] || '#ccc';
    c.beginPath(); c.arc(P(f.x), P(f.z), r * K, 0, 7); c.fill();
    if (U) { c.strokeStyle = '#ffd890'; c.lineWidth = 2 * d; c.stroke(); }
    if (f.elite || f.keybearer) { c.strokeStyle = f.keybearer ? '#ffd24a' : '#c070ff'; c.lineWidth = 3 * d; c.stroke(); }
    if (i === ui.sel) { c.strokeStyle = '#fff'; c.lineWidth = 2 * d; c.beginPath(); c.arc(P(f.x), P(f.z), r * K + 4 * d, 0, 7); c.stroke(); }
    c.fillStyle = '#000'; c.font = `${Math.round(0.5 * K)}px sans-serif`; c.fillText(String(i + 1), P(f.x), P(f.z));
  });
  if (!cv._wired) { cv._wired = true; wireMap(cv); }
}
function wireMap(cv) {
  const at = (ev) => { const r = cv.getBoundingClientRect(), a = ui.sit.arena, k = r.width / a.w; return { x: (ev.clientX - r.left) / k - 0.5, z: (ev.clientY - r.top) / k - 0.5 }; };
  const snap = (v, max) => Math.min(max - 1, Math.max(0, Math.round(v * 2) / 2));
  const hit = (p) => {
    const h = ui.sit.hero; if (Math.hypot(h.x - p.x, h.z - p.z) < 0.6) return 'hero';
    let best = -1, bd = 0.8;
    ui.sit.foes.forEach((f, i) => { const d = Math.hypot(f.x - p.x, f.z - p.z); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  cv.addEventListener('mousedown', (ev) => {
    const p = at(ev), a = ui.sit.arena, h = hit(p);
    if (ev.button === 2) { if (typeof h === 'number' && h >= 0) { ui.sit.foes.splice(h, 1); ui.sel = -1; dirty('sit'); renderSit(); renderSide(); } return; }
    if (h === 'hero') { ui.drag = 'hero'; return; }
    if (h >= 0) { ui.sel = h; ui.drag = h; renderSit(); renderSide(); return; }
    const x = snap(p.x, a.w), z = snap(p.z, a.h);
    if (ui.tool === 'pillar') {
      const tx = Math.round(p.x), tz = Math.round(p.z), list = a.pillars || (a.pillars = []);
      const i = list.findIndex(([px, pz]) => px === tx && pz === tz);
      if (i >= 0) list.splice(i, 1); else if (tx > 0 && tz > 0 && tx < a.w - 1 && tz < a.h - 1) list.push([tx, tz]);
    } else if (ui.tool === 'hero') { ui.sit.hero = { x, z }; }
    else if (ui.placeUnique) {
      if (ui.sit.foes.some((f) => f.unique)) toast('One Unique at a time: the old one makes room', 'warn');
      ui.sit.foes = ui.sit.foes.filter((f) => !f.unique);
      ui.sit.foes.push({ unique: ui.placeUnique, x, z }); ui.sel = ui.sit.foes.length - 1;
    } else {
      const f = { type: ui.placeType, x, z };
      if (ui.placeSkin) f.skin = ui.placeSkin;
      if (ui.placeElite === '!') f.keybearer = true;
      else if (ui.placeElite === '*') f.elite = { affixes: ['mighty'] };
      else if (ui.placeElite.startsWith('t:')) { const n = ui.placeElite.slice(2), t = getLib('elites', n); f.elite = { template: n }; if (t?.type) f.type = t.type; }
      ui.sit.foes.push(f); ui.sel = ui.sit.foes.length - 1;
    }
    dirty('sit'); renderSit(); renderSide();
  });
  addEventListener('mousemove', (ev) => {
    if (ui.drag === null || !ui.open) return;
    const p = at(ev), a = ui.sit.arena, x = snap(p.x, a.w), z = snap(p.z, a.h);
    if (ui.drag === 'hero') ui.sit.hero = { x, z }; else { const f = ui.sit.foes[ui.drag]; if (f) { f.x = x; f.z = z; } }
    dirty('sit'); drawMap();
  });
  addEventListener('mouseup', () => { if (ui.drag !== null) { ui.drag = null; renderSit(); } });
}

// ---------------------------------------------------------------- events
function onChange(ev) {
  const t = ev.target, c = ui.ch, s = ui.sit;
  if (t.id === 'labSeed') ui.seed = Math.max(0, +t.value | 0);
  else if (t.id === 'labSkill') ui.skill = t.value;
  else if (t.id === 'labSpeed') ui.speed = +t.value;
  else if (t.id === 'labMax') ui.maxTime = Math.max(5, +t.value || LAB.maxTime);
  else if (t.id === 'labBatch') ui.batch = Math.max(2, Math.min(200, +t.value | 0));
  else if (t.id === 'labChLoad' && t.value) { ui.ch = getLib('characters', t.value); ui.chName = t.value; ui.dirty.ch = false; renderChar(); drawMap(); }
  else if (t.id === 'labChSlot' && t.value) { const sl = listSlots().find((x) => x.slot === +t.value); if (sl?.s) { ui.ch = characterFromSave(sl.s.player); ui.chName = `Slot ${sl.slot} hero`; dirty('ch'); renderChar(); drawMap(); } }
  else if (t.id === 'labSitLoad' && t.value) { ui.sit = getLib('situations', t.value); ui.sitName = t.value; ui.sel = -1; ui.dirty.sit = false; renderSit(); renderSide(); }
  else if (t.id === 'labPlaceType') ui.placeType = t.value;
  else if (t.id === 'labPlaceSkin') { ui.placeSkin = t.value; renderSit(); }
  else if (t.id === 'labPlaceElite') ui.placeElite = t.value;
  else if (t.id === 'labPlaceUnique') ui.placeUnique = t.value;
  else if (t.id === 'labChName') ui.chName = t.value.trim();
  else if (t.id === 'labSitName') ui.sitName = t.value.trim();
  else if (t.id === 'simTarget') { ui.simTarget = t.value; if (ui.gemOpen) renderGems(); else renderChar(); }
  else if (t.id === 'gemTier') { ui.gemTier = +t.value; renderGems(); }
  else if (t.id === 'gemScope') { ui.gemScope = t.value; renderGems(); }
  else if (t.id === 'gemLeg') { ui.gemLeg = t.checked; renderGems(); }
  else if (t.id === 'expName') ui.expName = t.value.trim();
  else if (t.id === 'expNote') { ui.exp.note = t.value; ui.dirty.exp = true; }
  else if (t.id === 'expFilter') { ui.expFilter = t.value.trim().toLowerCase(); renderExp(); }
  else if (t.id === 'expOnly') { ui.expOnly = t.checked; renderExp(); }
  else if (t.dataset.km) { const k = KNOBS[t.dataset.km]; const v = +t.value; if (!k || !Number.isFinite(v)) return; setKnob(k.id, t.dataset.kind === 'value' ? (k.base ? v / k.base : 1) : v / (t.dataset.kind === 'pct' ? 100 : 1)); }
  else if (t.dataset.f) return charField(t);
  else if (t.dataset.s) return sitField(t);
  else if (t.dataset.e) return foeField(t);
}
function charField(t) {
  const c = ui.ch, f = t.dataset.f, slot = t.dataset.slot;
  if (f === 'tool') { ui.tool = t.value; return; }
  if (f === 'path') { const n = defaultCharacter(t.value); ui.ch = { ...n, lvl: c.lvl, picks: {}, life: c.life, mana: c.mana, gear: typicalGear(t.value, Math.max(1, c.gear?.main?.il || 1)) }; }
  else if (f === 'hero') c.hero = t.value;
  else if (f === 'experiment') { if (t.value) c.experiment = t.value; else delete c.experiment; }
  else if (f === 'lvl') c.lvl = +t.value;
  else if (f === 'pick') { c.picks = { ...c.picks, [t.dataset.k]: Math.max(0, +t.value | 0) }; }
  else if (f === 'life') c.life = Math.min(1, Math.max(0.01, +t.value / 100));
  else if (f === 'mana') c.mana = Math.min(1, Math.max(0, +t.value / 100));
  else if (slot) {
    c.gear ||= {};
    if (f === 'school') c.gear[slot] = t.value ? { kind: slot === 'amulet' ? 'amulet' : 'ring', school: t.value, il: c.gear[slot]?.il || 1, roll: c.gear[slot]?.roll || 1 } : null;
    else {
      const g = c.gear[slot] ||= { il: 1, roll: 1, gems: [] };
      if (f === 'kind') g.kind = t.value;
      else if (f === 'il') g.il = Math.max(1, +t.value | 0);
      else if (f === 'roll') g.roll = Math.max(0.5, Math.min(1.5, +t.value || 1));
      else if (f === 'gem') { g.gems = g.gems || []; g.gems[+t.dataset.i] = parseGem(t.value); }
    }
  }
  dirty('ch'); renderChar(); drawMap();
}
function sitField(t) {
  const s = ui.sit, f = t.dataset.s;
  if (f === 'w' || f === 'h') {
    s.arena[f] = Math.max(8, Math.min(100, +t.value | 0));
    const clampAll = (o) => { o.x = Math.min(o.x, s.arena.w - 1); o.z = Math.min(o.z, s.arena.h - 1); };
    s.foes.forEach(clampAll); clampAll(s.hero);
    s.arena.pillars = (s.arena.pillars || []).filter(([x, z]) => x < s.arena.w - 1 && z < s.arena.h - 1);
  } else if (f === 'biome') s.arena.biome = t.value;
  else if (f === 'depth') s.depth = +t.value;
  else if (f === 'tier') s.tier = +t.value;
  else if (f === 'wake') s.wake = t.value;
  else if (f === 'drops') s.drops = t.checked;
  else if (f === 'omen') { const set = new Set(s.omens || []); if (t.checked) set.add(t.value); else set.delete(t.value); s.omens = [...set]; }
  dirty('sit'); renderSit(); renderSide();
}
function foeField(t) {
  const f = ui.sit.foes[ui.sel]; if (!f) return;
  const k = t.dataset.e;
  if (k === 'unique') f.unique = t.value;
  else if (k === 'type') f.type = t.value;
  else if (k === 'skin') { if (t.value) f.skin = t.value; else delete f.skin; }
  else if (k === 'depth') { if (t.value) f.depth = +t.value; else delete f.depth; }
  else if (k === 'hp' || k === 'dmg') { const v = Math.max(0.05, Math.min(50, +t.value || 1)); if (v === 1) delete f[k]; else f[k] = v; }
  else if (k === 'keybearer') { if (t.checked) f.keybearer = true; else delete f.keybearer; }
  else if (k === 'elite') { if (t.checked) { f.elite = { affixes: ['mighty'] }; } else delete f.elite; }
  else if (k === 'template') { if (t.value) f.elite = { template: t.value, name: f.elite?.name }; else f.elite = { affixes: getLib('elites', f.elite.template)?.affixes || ['mighty'], name: f.elite?.name }; }
  else if (k === 'name') { f.elite.name = t.value.trim() || undefined; }
  else if (k === 'affix') { const set = new Set(f.elite.affixes || []); if (t.checked) set.add(t.value); else set.delete(t.value); f.elite.affixes = [...set]; }
  dirty('sit'); renderSit(); renderSide();
}

function onClick(ev) {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  if (ev.target.tagName === 'INPUT') return; // the seed count inside the batch button
  ev.preventDefault();
  const a = b.dataset.a;
  const need = (name, kind) => { if (!name) { toast(`Give the ${kind} a name first`, 'warn'); return false; } return true; };
  switch (a) {
    case 'human': case 'bot': return void startOnScreen(spec(a));
    case 'instant': { const log = runFight(spec('bot')); ui.last = log; ui.batchRes = null; G.mode = 'lab'; renderAll(); return; }
    case 'replay': if (ui.last?.inputs?.length) startOnScreen({ ...spec('replay'), character: ui.last.character, situation: ui.last.situation, seed: ui.last.seed, inputs: ui.last.inputs }); return;
    case 'batch': return void runBatch();
    case 'look': return void preview(true);
    case 'expOpen': ui.gemOpen = false; $('lab').classList.remove('gemmode'); return openExp();
    case 'gemOpen': ui.gemOpen = true; ui.expOpen = false; $('lab').classList.remove('expmode'); $('lab').classList.add('gemmode'); renderGems(); return;
    case 'gemClose': ui.gemOpen = false; $('lab').classList.remove('gemmode'); renderAll(); return;
    case 'expClose': ui.expOpen = false; $('lab').classList.remove('expmode'); renderAll(); return;
    case 'expEditCh': return openExp(ui.ch.experiment);
    case 'cmpExp': return void runCompare('exp');
    case 'cmpPaths': return void runCompare('paths');
    case 'cmpCopy': return copy(JSON.stringify(ui.cmp));
    case 'expGroup': ui.expGroup = b.dataset.g; renderExp(); return;
    case 'expNew': ui.exp = { note: '', knobs: {} }; ui.expName = ''; ui.dirty.exp = true; renderExp(); return;
    case 'expSave': if (need(ui.expName, 'experiment')) { putLib('experiments', ui.expName, ui.exp); ui.dirty.exp = false; toast(`Saved experiment “${ui.expName}”`, 'gold'); renderAll(); } return;
    case 'expDel': if (ui.expName && deleteLib('experiments', ui.expName)) { toast(`Deleted experiment “${ui.expName}”`); if (ui.ch.experiment === ui.expName) delete ui.ch.experiment; ui.expName = ''; ui.exp = { note: '', knobs: {} }; } renderAll(); return;
    case 'expLoad': loadExp(b.dataset.n); return;
    case 'expUse': if (need(ui.expName, 'experiment')) { if (ui.dirty.exp) { putLib('experiments', ui.expName, ui.exp); ui.dirty.exp = false; } ui.ch.experiment = ui.expName; dirty('ch'); toast(`${ui.chName || 'The character'} now fights with “${ui.expName}” (save the character to keep it)`, 'gold'); renderAll(); } return;
    case 'knobStep': { const id = b.dataset.k, f = +b.dataset.f, m = (ui.exp.knobs[id] ?? 1) * f; setKnob(id, m); return; }
    case 'knobReset': setKnob(b.dataset.k, 1); return;
    case 'expClear': ui.exp.knobs = {}; ui.dirty.exp = true; renderExp(); return;
    case 'dice': ui.seed = randomSeed() % 100000; renderAll(); return;
    case 'close': return closeLab();
    case 'chSave': if (need(ui.chName, 'character')) { putLib('characters', ui.chName, ui.ch); ui.dirty.ch = false; toast(`Saved character “${ui.chName}”`, 'gold'); renderChar(); } return;
    case 'chDel': if (ui.chName && deleteLib('characters', ui.chName)) toast(`Deleted character “${ui.chName}”`); renderChar(); return;
    case 'chNew': ui.ch = defaultCharacter(ui.ch.path); ui.chName = ''; dirty('ch'); renderChar(); drawMap(); return;
    case 'typical': ui.ch.gear = typicalGear(ui.ch.path, +$('labTypDepth').value, +$('labTypGem').value); dirty('ch'); renderChar(); return;
    case 'unraw': { const s = b.dataset.slot; ui.ch.gear[s] = specFromItem(s, ui.ch.gear[s].item); dirty('ch'); renderChar(); return; }
    case 'sitSave': if (need(ui.sitName, 'situation')) { putLib('situations', ui.sitName, ui.sit); ui.dirty.sit = false; toast(`Saved situation “${ui.sitName}”`, 'gold'); renderSit(); } return;
    case 'sitDel': if (ui.sitName && deleteLib('situations', ui.sitName)) toast(`Deleted situation “${ui.sitName}”`); renderSit(); return;
    case 'sitNew': ui.sit = defaultSituation(); ui.sitName = ''; ui.sel = -1; dirty('sit'); renderSit(); renderSide(); return;
    case 'pick': ui.sel = +b.dataset.i; renderSit(); renderSide(); return;
    case 'delFoe': ui.sit.foes.splice(+b.dataset.i, 1); ui.sel = -1; dirty('sit'); renderSit(); renderSide(); return;
    case 'tplSave': {
      const f = ui.sit.foes[ui.sel], n = $('labTplName').value.trim();
      if (!f?.elite || !need(n, 'template')) return;
      const aff = f.elite.template ? getLib('elites', f.elite.template)?.affixes : f.elite.affixes;
      putLib('elites', n, { affixes: aff || [], type: f.type, title: f.elite.name || '' });
      f.elite = { template: n, name: f.elite.name }; dirty('sit');
      toast(`Saved elite template “${n}”`, 'gold'); renderSit(); renderSide(); return;
    }
    case 'tplApply': { const f = ui.sit.foes[ui.sel], t = getLib('elites', b.dataset.n); if (f && t) { f.elite = { template: b.dataset.n }; if (t.type) f.type = t.type; dirty('sit'); renderSit(); renderSide(); } return; }
    case 'tplDel': deleteLib('elites', b.dataset.n); toast(`Deleted elite template “${b.dataset.n}”`); renderSit(); renderSide(); return;
    case 'logDl': return download(`seraphfall-lab-${ui.last.seed}.json`, JSON.stringify(ui.last, null, 1));
    case 'logCopy': return copy(JSON.stringify(ui.last));
    case 'batchCopy': return copy(JSON.stringify(ui.batchRes));
    case 'libExport': return download('seraphfall-lab-library.json', JSON.stringify(exportLib(), null, 1));
    case 'libImport': $('labFile').click(); return;
  }
}
async function runBatch() {
  const n = ui.batch, base = ui.seed, s = spec('bot'), runs = [];
  for (let i = 0; i < n; i++) {
    const log = runFight({ ...s, seed: base + i });
    runs.push({ seed: base + i, ...log.result });
    $('labBarText').textContent = `Bot × ${n}: ${i + 1} done`;
    await new Promise((r) => setTimeout(r, 0));
  }
  G.mode = 'lab';
  ui.batchRes = { name: s.name, skill: ui.skill, runs };
  renderAll();
}
function onImport(ev) {
  const file = ev.target.files?.[0]; if (!file) return;
  file.text().then((txt) => {
    const n = importLib(txt);
    toast(`Library: ${n.characters} characters, ${n.situations} situations, ${n.elites} elite templates`, 'gold');
    renderAll();
  }).catch((e) => toast(`Could not read that file: ${e.message}`, 'warn'));
  ev.target.value = '';
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function copy(text) {
  navigator.clipboard?.writeText(text).then(() => toast('Copied to the clipboard', 'gold'), () => toast('The clipboard is not available here; use the download', 'warn'));
}

// ---------------------------------------------------------------- experiments (js/tuning.js, ADR 0037)
const expLine = (name) => { const e = resolveSafe(name); return e ? experimentSummary(e) : 'not in the library'; };
function resolveSafe(name) { try { return resolveExperiment(name); } catch (e) { return null; } }
function openExp(name) {
  ui.expOpen = true; $('lab').classList.add('expmode');
  if (name !== undefined) loadExp(name); else renderExp();
}
function loadExp(name) {
  const e = getLib('experiments', name); if (!e) { toast(`No experiment “${name}”`, 'warn'); return; }
  ui.exp = { note: e.note || '', knobs: { ...(e.knobs || {}) } }; ui.expName = name; ui.dirty.exp = false;
  const first = experimentRows({ knobs: ui.exp.knobs })[0]; if (first) ui.expGroup = first.group;
  renderExp();
}
function setKnob(id, m) {
  m = Math.round(m * 1000) / 1000;
  if (!Number.isFinite(m) || m <= 0 || Math.abs(m - 1) < 1e-9) delete ui.exp.knobs[id]; else ui.exp.knobs[id] = m;
  ui.dirty.exp = true; renderExp();
}
const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : (+v.toFixed(3)).toString());
function renderExp() {
  if (!ui.expOpen) return;
  const e = ui.exp, rows = experimentRows({ knobs: e.knobs });
  const byGroup = {}; for (const r of rows) byGroup[r.group] = (byGroup[r.group] || 0) + 1;
  $('labExpList').innerHTML = `
<h3 class="${ui.dirty.exp ? 'dirty' : ''}">Experiment</h3>
<div class="row"><input class="name" id="expName" placeholder="name" value="${esc(ui.expName)}"><button data-a="expSave">Save</button><button class="danger" data-a="expDel">Delete</button><button data-a="expNew">New</button></div>
<div class="row"><input id="expNote" style="width:100%" placeholder="what it tries" value="${esc(e.note || '')}"></div>
<div class="row"><button class="go" data-a="expUse" title="The character on the left fights with this experiment">Use for ${esc(ui.chName || 'this character')}</button><button data-a="expClear">Reset all</button><button data-a="expClose">✕ Back to the editor</button></div>
<h4>Changes (${rows.length})</h4>
<table>${rows.map((r) => `<tr><td>${esc(r.group)}</td><td>${esc(knobLabel(r.id))}</td><td>${fmt(r.base)} → <b>${fmt(r.value)}</b></td><td class="${r.mul > 1 ? 'up' : 'down'}">×${r.mul}</td></tr>`).join('') || '<tr><td class="muted">None yet: pick numbers on the right.</td></tr>'}</table>
<h4>Saved experiments</h4>
<table>${listLib('experiments').map((n) => `<tr><td><a href="#" data-a="expLoad" data-n="${esc(n)}"><b>${esc(n)}</b></a></td><td class="muted">${esc(expLine(n))}</td></tr>`).join('')}</table>
<p class="muted">An experiment multiplies the game's own numbers; the game as it ships stays as it is. A character fights with it when its Build names it. In the debug menu (F2) a run can be played with one. Weapon base damage only reaches items made after the change.</p>`;
  const q = ui.expFilter;
  const list = Object.values(KNOBS).filter((k) => (q ? k.id.toLowerCase().includes(q) : k.group === ui.expGroup) && (!ui.expOnly || e.knobs[k.id]));
  $('labExpKnobs').innerHTML = `
<div class="row"><div class="tabs">${KNOB_GROUPS.map((g) => `<button data-a="expGroup" data-g="${esc(g)}" class="${g === ui.expGroup && !q ? 'on' : ''}">${esc(g)}${byGroup[g] ? ` (${byGroup[g]})` : ''}</button>`).join('')}</div>
  <input id="expFilter" placeholder="search all, e.g. cleave" value="${esc(ui.expFilter)}"><label><input type="checkbox" id="expOnly" ${ui.expOnly ? 'checked' : ''}> changed only</label></div>
<table class="knobs"><tr><th>number</th><th>ships as</th><th>change</th><th>×</th><th>%</th><th>becomes</th><th></th></tr>
${list.map((k) => {
    const m = e.knobs[k.id] ?? 1, v = k.whole ? Math.round(k.base * m) : k.base * m;
    return `<tr class="${m !== 1 ? 'chg' : ''}"><td title="${esc(k.id)}">${esc(q ? k.id : knobLabel(k.id))}</td><td>${fmt(k.base)}</td>
<td><button data-a="knobStep" data-k="${k.id}" data-f="0.8">−20 %</button><button data-a="knobStep" data-k="${k.id}" data-f="0.9">−10 %</button><button data-a="knobStep" data-k="${k.id}" data-f="${1 / 0.9}">+10 %</button><button data-a="knobStep" data-k="${k.id}" data-f="1.2">+20 %</button></td>
<td><input type="number" step="0.05" min="0.01" data-km="${k.id}" data-kind="mul" value="${+m.toFixed(3)}"></td>
<td><input type="number" step="5" data-km="${k.id}" data-kind="pct" value="${Math.round(m * 100)}"></td>
<td><input type="number" step="any" data-km="${k.id}" data-kind="value" value="${+(+v).toFixed(4)}" class="${m > 1 ? 'up' : m < 1 ? 'down' : ''}"></td>
<td>${m !== 1 ? `<button data-a="knobReset" data-k="${k.id}" title="back to the shipped number">↺</button>` : ''}</td></tr>`;
  }).join('')}</table>
<p class="muted">power: every hit the path deals · vigor: its max life · dmg, life, mana: the path bonus · cd: cooldown in seconds (lower is faster) · cost: mana. Foes: hp, dmg, speed, cd and windup per role; SCALING is how much life and damage foes gain per threat step, and SCALING.move the base move speed of hero and foes.</p>`;
}

// ---- comparing: the bot fights the same situation in several variants, once per seed
const CMP_COLS = [['won', 'won'], ['winTime', 'time (wins)'], ['hpLeft', 'life left'], ['dps', 'dealt/s'], ['dtps', 'taken/s'], ['kpm', 'kills/min'], ['apm', 'presses/min'], ['healed', 'healed']];
async function runCompare(kind) {
  if (ui.busy) return;
  const base = spec('bot');
  let variants;
  if (kind === 'exp') {
    const name = ui.ch.experiment;
    if (!name) { toast('Pick a Build (an experiment) for the character first, or open ⚗ Experiments', 'warn'); return; }
    variants = [{ label: 'as it ships', experiment: null }, { label: `⚗ ${name}`, experiment: name }];
  } else {
    const chs = samePowerCharacters(ui.ch);
    variants = Object.entries(chs).map(([path, c]) => ({ label: PATHS[path].name + (c.experiment ? ` ⚗ ${c.experiment}` : ''), character: c }));
  }
  ui.busy = true;
  const out = [], n = ui.batch;
  try {
    for (const v of variants) {
      const results = [];
      for (let i = 0; i < n; i++) {
        const s = { ...base, ...(v.character ? { character: v.character } : {}), ...('experiment' in v ? { experiment: v.experiment } : {}), seed: ui.seed + i };
        results.push({ seed: s.seed, ...runFight(s).result });
        $('labBarText').textContent = `${v.label}: ${i + 1} / ${n}`;
        await new Promise((r) => setTimeout(r, 0));
      }
      out.push({ label: v.label, ...aggregate(results), results });
    }
  } catch (e) { toast(String(e.message || e), 'warn'); }
  ui.busy = false; G.mode = 'lab';
  ui.cmp = { kind, name: base.name, skill: ui.skill, seeds: [ui.seed, ui.seed + n - 1], rows: out };
  ui.batchRes = null;
  renderAll();
}
function renderCompare() {
  const c = ui.cmp, first = c.rows[0];
  const delta = (r, k) => {
    if (r === first || first[k] == null || r[k] == null || !first[k]) return '';
    const d = (r[k] - first[k]) / Math.abs(first[k]) * 100; if (Math.abs(d) < 0.5) return '';
    return ` <span class="${d > 0 === (k !== 'dtps' && k !== 'winTime' && k !== 'apm') ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d.toFixed(0)} %</span>`;
  };
  const cell = (r, k) => (k === 'won' ? `${r.won} / ${r.runs}` : k === 'hpLeft' ? `${Math.round(r.hpLeft * 100)} %` : r[k] ?? '—');
  return `<h3 style="margin-top:12px">${c.kind === 'exp' ? 'With and without' : 'Three paths'}</h3>
<div class="muted">${esc(c.name)} · bot ${c.skill} · seeds ${c.seeds[0]}–${c.seeds[1]}</div>
<table><tr><th></th>${CMP_COLS.map(([, l]) => `<th>${l}</th>`).join('')}</tr>
${c.rows.map((r) => `<tr><td><b>${esc(r.label)}</b></td>${CMP_COLS.map(([k]) => `<td>${cell(r, k)}${delta(r, k)}</td>`).join('')}</tr>`).join('')}</table>
<div class="muted">Kills/min is the clearing speed, presses/min the workload (the bot's presses, so a yardstick, not a person). Green: better for the hero than the first row.</div>
<div class="row"><button data-a="cmpCopy">Copy results JSON</button></div>`;
}
