// The scaling test (ADR 0092): four Depth Trials with a fixed reference set each, to find out whether the harder
// difficulties can scale themselves. Normal depth 8 is the anchor and plays with its own values; Nightmare depths 1, 4
// and 8 get theirs from a formula. Trials only: runs keep the shipped values (DEPTH_TUNE).
//
// The formula: as many hits to kill a foe, and to be killed by one, as at the anchor, for a FIXED reference hero per
// depth, never for the hero who plays (or better gear would be worth nothing). Foe life follows the reference hero's
// damage per second, foe damage follows its effective life (both from the gear sheet, gearsim.js).
import { DIFFICULTIES, RUN, enemyHpMul, enemyDmgMul } from './data.js';
import { gearSheet } from './gearsim.js';

export const SCALE_SET = 'scale'; // the id of the reference set in the trial's gear list
const COLOURS = { main: 'sapphire', off: 'topaz', armor: 'ruby' };
export const SCALE = {
  anchor: { tier: 0, depth: 8 },
  // gem tiers per socket: the anchor's are the 80 % gem model (TRIAL.gems); those of Nightmare are assumed, not
  // simulated: Seraphic on arrival, Halcyonic step by step up to depth 4
  trials: [
    { tier: 0, depth: 8, gems: { main: [4], off: [4, 4], armor: [4, 4, 4] } },
    { tier: 1, depth: 1, gems: { main: [4], off: [4, 4], armor: [4, 4, 4] } },
    { tier: 1, depth: 4, gems: { main: [5], off: [5, 5], armor: [5, 5, 5] } },
    { tier: 1, depth: 8, gems: { main: [5], off: [5, 5], armor: [5, 5, 5] } },
  ],
};
export const isAnchor = (tier, depth) => tier === SCALE.anchor.tier && depth === SCALE.anchor.depth;
export const scaleTrial = (tier, depth) => SCALE.trials.find((t) => t.tier === tier && t.depth === depth) || null;

// the fixed set of a depth of the test: the depth's default gear (`base`, trial.js defaultSet) with fixed gems
export function scaleSet(base, tier, depth) {
  const t = scaleTrial(tier, depth); if (!t) return null;
  const ch = JSON.parse(JSON.stringify(base));
  for (const [k, tiers] of Object.entries(t.gems)) ch.gear[k].gems = tiers.map((g) => ({ c: COLOURS[k], t: g }));
  ch.from = `Scaling test set: ${DIFFICULTIES[tier].name} depth ${depth}`;
  return ch;
}

// a hero's gear sheet as if on `tier` (Seraphic gems and better awaken there)
function sheetOn(ch, tier) {
  const { tier: t0, diff: d0 } = RUN;
  RUN.tier = tier; RUN.diff = DIFFICULTIES[tier];
  try { return gearSheet(ch); } finally { RUN.tier = t0; RUN.diff = d0; }
}
const r2 = (v) => Math.round(v * 100) / 100;
// the foe multipliers of a depth from the anchor's (`am`), with setOf(tier, depth) = the reference hero there
export function scaledMults(am, tier, depth, setOf) {
  const A = SCALE.anchor, D = DIFFICULTIES[tier], AD = DIFFICULTIES[A.tier];
  const ref = sheetOn(setOf(A.tier, A.depth), A.tier), me = sheetOn(setOf(tier, depth), tier);
  // what the depth itself does to a foe's life and damage, against the anchor
  const life = (me.dps / ref.dps) * (enemyHpMul(A.depth) * AD.hp) / (enemyHpMul(depth) * D.hp);
  const dmg = (me.ehp / ref.ehp) * (enemyDmgMul(A.depth) * AD.dmg) / (enemyDmgMul(depth) * D.dmg);
  return { nd: r2(am.nd * dmg), nh: r2(am.nh * life), ed: r2(am.ed * dmg), eh: r2(am.eh * life), ud: am.ud, uh: am.uh, sm: am.sm,
    pk: r2(am.pk * AD.count / D.count) }; // the same number of foes per hall: the difficulty adds its own on top
}
