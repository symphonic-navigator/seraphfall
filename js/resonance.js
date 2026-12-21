// Resonance procs of the Hunter (ADR 0076). A full 3/3 set of the Hunt (two rings and the amulet) gives:
//   always:    Triple Shot a flat PLAYER.resonance.triple.chance (25 %) that a normal shot is a triple shot
//              (Chris 2026-12-21: the old always-on triple shot, back as a proc)
// and every arrow rolls each unlocked effect on its own:
//   Normal:    Pierce     the arrow passes through every foe in its line
//   Nightmare: Chain      on its first hit it arcs on to nearby foes
//   Judgement: Detonation on its first hit it explodes
// An effect stays unlocked on the later difficulties. Its chance climbs with the set's strength, the summed power
// of the three pieces, from PLAYER.resonance[k].from to .to. Strength follows the depth closely (a very good set
// is only ~5 % above a typical one, analysis 2026-12-21), so the anchors are the strength a typical set has at
// the end of the difficulty's first depth and a very good one (p90) at the end of its last depth.
// Rules: separate rolls, only the hero's own arrows (bow and Multishot) roll, a chain arc or a blast never procs.
// This module holds the numbers and the on-screen state; entities.js plays the effects.
import { PLAYER, RUN } from './data.js';

export const RES_PROCS = ['pierce', 'chain', 'detonate']; // index = the difficulty tier that unlocks it
export const RES_SHOWN = ['triple', ...RES_PROCS]; // everything that shows as a proc on the hero ring
export const RES_NAMES = { triple: 'Triple Shot', pierce: 'Pierce', chain: 'Chain', detonate: 'Detonation' };
export const RES_COLORS = { triple: '#9ad87a', pierce: '#f4e7b0', chain: '#b98cff', detonate: '#ff8a4a' };
export const RES_HEX = { triple: 0x9ad87a, pierce: 0xf4e7b0, chain: 0xb98cff, detonate: 0xff8a4a };
// [typical strength at the end of the tier's first depth, very good strength at the end of its last depth]
// from tools/resonance/sim.py (20 000 Hunter runs; items per depth from the balance simulator)
export const RES_STRENGTH = [[35, 107], [111, 188], [191, 270]];
const TIER_NAMES = ['Normal', 'Nightmare', 'Judgement'];

// the summed power of the path's three pieces, 0 without a full set
export function resStrength(eq, path) {
  const L = ['ring1', 'ring2', 'amulet'].map((k) => eq[k]);
  return L.every((j) => j && j.school === path) ? L.reduce((a, j) => a + (j.power || 0), 0) : 0;
}
// the chance of effect `k` for a set of `strength` on difficulty tier `tier` (0 = locked or no full set)
export function resChance(k, strength, tier = RUN.tier) {
  const i = RES_PROCS.indexOf(k);
  if (i < 0 || !(strength > 0) || tier < i) return 0;
  const R = PLAYER.resonance[k], [a, b] = RES_STRENGTH[i];
  const f = Math.max(0, Math.min(1, (strength - a) / (b - a)));
  return R.from + (R.to - R.from) * f;
}
// { pierce, chain, detonate } for the hero's stats (only the Hunter has procs so far)
export function resChances(s, path, tier = RUN.tier) {
  const out = {};
  for (const k of RES_PROCS) out[k] = path === 'bow' && s.resonant ? resChance(k, s.resStrength, tier) : 0;
  return out;
}
// does this normal shot become a triple shot? (flat chance with a full set, every difficulty)
export const tripleChance = (s, path) => (path === 'bow' && s.resonant ? PLAYER.resonance.triple.chance : 0);
export function rollTriple(s, path) { const c = tripleChance(s, path); return c > 0 && Math.random() < c; }
// what one arrow rolled: null when nothing, else { pierce, chain, detonate } booleans
export function rollRes(s, path) {
  if (path !== 'bow' || !s.resonant) return null;
  const c = resChances(s, path);
  let any = false; const r = {};
  for (const k of RES_PROCS) { r[k] = c[k] > 0 && Math.random() < c[k]; any = any || r[k]; }
  return any ? r : null;
}
// the next effect still locked, for the inventory: { k, tier name } or null
export function nextRes(tier = RUN.tier) {
  const i = tier + 1;
  return i < RES_PROCS.length ? { k: RES_PROCS[i], name: RES_NAMES[RES_PROCS[i]], tier: TIER_NAMES[i] } : null;
}

// ---- on screen: a proc shows like Fury (a named bar on the hero ring), repeats within `show` stack (Chain ×3)
// returns true for the first proc of a streak (the caller then shows the big callout)
export function noteProc(p, k) {
  const R = p.resFx || (p.resFx = {});
  const st = R[k] && R[k].t > 0 ? R[k] : (R[k] = { n: 0 });
  st.n++; st.t = PLAYER.resonance.show;
  return st.n === 1;
}
export function tickRes(p, dt) {
  if (!p.resFx) return;
  for (const st of Object.values(p.resFx)) if (st.t > 0) st.t -= dt;
}
// [buff key, fill 0..1, label] for ui.js's ring bars, newest first
export function resBuffs(p) {
  if (!p.resFx) return [];
  return RES_SHOWN.filter((k) => p.resFx[k]?.t > 0)
    .sort((a, b) => p.resFx[b].t - p.resFx[a].t)
    .map((k) => { const st = p.resFx[k]; return [k, st.t / PLAYER.resonance.show, st.n > 1 ? `${RES_NAMES[k]} ×${st.n}` : RES_NAMES[k]]; });
}
// "Triple Shot 25 % · Pierce 18 % · Chain 6 %" for the inventory and the Compendium
export function resLine(s, path, tier = RUN.tier) {
  const c = resChances(s, path, tier);
  return [`${RES_NAMES.triple} ${Math.round(tripleChance(s, path) * 100)} %`,
    ...RES_PROCS.filter((k, i) => i <= tier).map((k) => `${RES_NAMES[k]} ${Math.round(c[k] * 100)} %`)].join(' · ');
}
