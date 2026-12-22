// Experiments (ADR 0037): named sets of changes to the game's tuning numbers, for the Balancing Lab and for a
// test run. An experiment is { name, note, knobs: { 'PLAYER.cleave.dmg': 1.2, ... } }: every knob is a
// multiplier on the number as the game ships it, so "+20 %" stays +20 % when the base number changes later.
//
// KNOBS lists every number an experiment can touch: the heroes' path bonuses and skills (PLAYER, TRAP), the
// weapon bases, the gems (GEM_SPEC), the foes (ENEMIES, SKIN_TUNE, SCALING, PRESSURE, ESCAPE), the elites (ELITES),
// the Volatile Dead and Glass Cannon omens (VOLATILE, GLASS) and the Archon (BOSS). Each knob is a path into one of those tables. useExperiment() writes base x multiplier
// into the tables and recomputes the hero; clearing it writes the shipped numbers back. Only one experiment is
// in force at a time: a lab fight brings its character's own and puts the run's back when it ends.
//
// Weapon bases only reach items made after the change (the Lab builds its gear fresh for every fight).
import { G } from './state.js';
import { PLAYER, TRAP, ENEMIES, WEAPONS, GEM_SPEC, SCALING, SKIN_TUNE } from './data.js';
import { ELITES } from './elites.js';
import { PRESSURE, ESCAPE } from './pressure.js';
import { VOLATILE, GLASS } from './modifiers.js';
import { BOSS, computeStats } from './entities.js';
import { UNIQUES } from './uniques.js';

const TABLES = { PLAYER, TRAP, ENEMIES, WEAPONS, GEM_SPEC, SCALING, SKIN_TUNE, ELITES, PRESSURE, ESCAPE, BOSS, VOLATILE, GLASS, UNIQUES };
// counts that must stay whole numbers
const WHOLE = new Set(['arrows', 'max', 'shots', 'every', 'hands', 'pools', 'sockets', 'mana', 'life', 'spellCost', 'healCost', 'cost', 'novaCost', 'baseHp', 'baseMana', 'extraAffixes', 'bonusItems', 'jumps', 'cap', 'candles', 'lanterns', 'pods', 'effigies', 'maxTithe', 'bombs', 'ringShots', 'dead']);
// numbers that are not balance (left out of the knob list)
const SKIP = new Set(['PLAYER.bagSize', 'ENEMIES.*.r', 'ENEMIES.*.xp', 'ELITES.scale', 'ELITES.xpMul', 'ELITES.uber.scale', 'ELITES.uber.xpMul', 'PRESSURE.*.minThreat', 'ESCAPE.minThreat', 'BOSS.transform', 'WEAPONS.*.sockets', 'UNIQUES.*.depth', 'UNIQUES.*.height', 'UNIQUES.*.r', 'UNIQUES.*.look']);
const skipped = (id) => SKIP.has(id) || SKIP.has(id.replace(/^(\w+)\.(\w+)\./, '$1.*.'));

// a group per hero path and for the foes, for the editor
function groupOf(id) {
  const [t, a] = id.split('.');
  if (t === 'TRAP') return 'Hunter';
  if (t === 'GEM_SPEC') return 'Gems';
  if (t === 'WEAPONS') return { sword: 'Blade', axe: 'Blade', bow: 'Hunter', crossbow: 'Hunter', wand: 'Mystic' }[a] || 'Heroes';
  if (t === 'ENEMIES' || t === 'SKIN_TUNE' || t === 'SCALING') return 'Foes';
  if (t === 'PRESSURE' || t === 'ESCAPE') return 'Foe moves';
  if (t === 'ELITES') return 'Elites';
  if (t === 'BOSS') return 'Archon';
  if (t === 'UNIQUES') return 'Uniques';
  if (t === 'VOLATILE' || t === 'GLASS') return 'Omens';
  if (['blade', 'cleave', 'charge', 'chargeX', 'block', 'swordTime', 'swordRange', 'swordArc', 'axeTime'].includes(a) || id === 'PLAYER.healCd.sword') return 'Blade';
  if (['hunter', 'fury', 'resonance', 'multishot', 'bowCd', 'arrowSpeed', 'boltCd', 'boltSpeed'].includes(a) || id === 'PLAYER.healCd.bow') return 'Hunter';
  if (['mystic', 'wandSpell', 'novaCost', 'novaCd', 'novaRadius', 'novaMul', 'spellCost', 'spellBase', 'spellRadius', 'spellSpeed', 'spellCd', 'offPathSpell'].includes(a) || id === 'PLAYER.healCd.magic') return 'Mystic';
  return 'Heroes';
}
export const KNOB_GROUPS = ['Blade', 'Hunter', 'Mystic', 'Heroes', 'Gems', 'Foes', 'Foe moves', 'Elites', 'Omens', 'Archon', 'Uniques'];

// the knob list, from walking the tables once (numbers and arrays of numbers; functions and strings are left out)
export const KNOBS = (() => {
  const out = {};
  const walk = (obj, path) => {
    for (const [k, v] of Object.entries(obj)) {
      const id = `${path}.${k}`;
      if (typeof v === 'number') { if (!skipped(id)) out[id] = { id, group: groupOf(id), whole: WHOLE.has(k) && Number.isInteger(v), base: v }; }
      else if (Array.isArray(v)) v.forEach((x, i) => { if (typeof x === 'number' && !skipped(id)) out[`${id}.${i}`] = { id: `${id}.${i}`, group: groupOf(id), whole: false, base: x }; });
      else if (v && typeof v === 'object') walk(v, id);
    }
  };
  for (const [name, t] of Object.entries(TABLES)) walk(t, name);
  // the gem colours' display data is no balance
  for (const id of Object.keys(out)) if (/^GEM_SPEC\.\w+\.hex$/.test(id)) delete out[id];
  return out;
})();

function locate(id) {
  const parts = id.split('.'), key = parts.pop();
  let o = TABLES[parts.shift()];
  for (const p of parts) o = o?.[p];
  return o && key in o ? { o, key } : null;
}
// a knob's value as it is in force now
export function knobValue(id) { const l = locate(id); return l ? l.o[l.key] : undefined; }
// a readable name: 'PLAYER.cleave.dmg' -> 'cleave · dmg'
export const knobLabel = (id) => id.split('.').slice(1).join(' · ');

// ---------------------------------------------------------------- experiments in force
let current = null;   // the experiment in force now (null: the game as it ships)
let runExp = null;    // the one chosen for the run in the debug menu (comes back after a lab fight)

function write(exp) {
  for (const k of Object.values(KNOBS)) {
    const l = locate(k.id); if (!l) continue;
    const m = exp?.knobs?.[k.id];
    let v = Number.isFinite(m) && m !== 1 ? k.base * m : k.base;
    if (k.whole) v = Math.round(v);
    l.o[l.key] = v;
  }
  if (G.player?.eq?.main) computeStats();
}
// put an experiment in force (null or undefined: back to the shipped numbers)
export function useExperiment(exp) {
  const e = exp && Object.keys(exp.knobs || {}).length ? exp : null;
  if (!e && !current) return null;
  current = e ? { ...e, knobs: { ...e.knobs } } : null;
  write(current);
  return current;
}
export const currentExperiment = () => current;
// the run's experiment (debug menu); also put in force now
export function setRunExperiment(exp) { runExp = exp || null; return useExperiment(runExp); }
export const runExperiment = () => runExp;
// after a lab fight: the run's experiment again
export const restoreRunExperiment = () => useExperiment(runExp);

// the knobs an experiment changes, for the editor and the log: [{ id, group, base, mul, value }]
export function experimentRows(exp) {
  return Object.entries(exp?.knobs || {}).filter(([id, m]) => KNOBS[id] && m !== 1).map(([id, m]) => {
    const k = KNOBS[id]; let value = k.base * m; if (k.whole) value = Math.round(value);
    return { id, group: k.group, base: k.base, mul: Math.round(m * 1000) / 1000, value: Math.round(value * 1000) / 1000 };
  });
}
// a short line: "Blade · power x1.2, cleave · dmg x1.2"
export const experimentSummary = (exp) => experimentRows(exp).map((r) => `${knobLabel(r.id)} ×${r.mul}`).join(', ') || 'no changes';
