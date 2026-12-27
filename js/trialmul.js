// Depth Trials (ADR 0059): the four foe multipliers of the trial in play, kept in a module with no imports so
// entities.js can read them without an import cycle. trial.js sets them; with no trial running every
// multiplier is 1 and the game is exactly the game as it ships.
//
//   nd  damage dealt by normal foes        nh  life of normal foes
//   ed  damage dealt by elites (named elites and Uber Elites)   eh  life of elites
// The Archon is left out: it has its own BOSS knobs in the Balancing Lab (tuning.js).
// The depth tuning the game ships, folded in from Chris' Depth Trials (absolute, on top of the base numbers in
// data.js; a depth not listed plays at 1). Index: difficulty tier (0 Normal, 1 Nightmare, 2 Judgement), then depth.
//   2026-12-20: Normal depth 1 approved by Chris ("knackig, aber nicht übertrieben", not cleared every try), depth 2 too,
//   depth 3 after fight #347 ("engaging" with a near-ideal gem setup).
//   sm: how many foes an Uber Elite calls for aid, x ELITES.uber.summon.count (0 = none)
//   Brutes hit 2.1 x as hard as a warrior to begin with, and every bonus multiplies on top of that (fight #1166,
//   2026-12-24: one follow-up for more than a full life). Factors on their damage only (ADR 0093):
//   br  all brutes    bm  mighty ones (x1.4 becomes x1.2)    bu  Uber Elites (their x1.1, on depth 2 also ud, is taken back)
//   bc  the opening charge (x1.3 becomes x1)
//   bh / sh  life of brutes / shades, normal and named ones (not Uber Elites)
//   us  life of Uber Elites that are shades: arrows lose 60 % on them (ADR 0139)
//   be  life of named brutes, on top of bh
//   wc  a warrior Uber Elite's combo: its Strike and Follow-up (fight #1200: 282 damage in 2.5 s; Chris: 7 % off, no more)
//   Aim: without an omen no blow takes much more than half the life of a hero in the depth's normal gear.
export const DEPTH_TUNE = {
  0: {
    1: { nd: 1.10, nh: 1.05, ed: 1.05, eh: 1.05, pk: 1.10, bc: 0.77 },
    2: { nd: 1.15, nh: 1.05, ed: 1.00, eh: 1.00, ud: 1.50, uh: 1.50, pk: 1.25, bm: 0.86, bu: 0.61, bc: 0.77 }, // 2026-12-20: "echt gut", Uber phase 2 + combos on
    3: { nd: 1.35, nh: 1.10, ed: 1.15, eh: 1.60, ud: 1.00, uh: 0.75, pk: 1.25, bm: 0.86, bu: 0.91, bc: 0.77 }, // 2026-12-20 #347
    4: { nd: 1.63, nh: 1.76, ed: 1.42, eh: 1.95, ud: 1.00, uh: 1.09, pk: 1.30, bm: 0.86, bu: 0.91, bc: 0.77 }, // 2026-12-23: Chris' live values from his run (less life, more damage), ADR 0093
    5: { nd: 1.96, nh: 2.44, ed: 1.68, eh: 2.56, ud: 1.00, uh: 0.98, pk: 1.35, br: 0.70, bm: 0.86, bu: 0.91, bc: 0.77, wc: 0.93 }, // 2026-12-23: Chris' live values from his run (fights #1048-#1057); uh 1.04 -> 0.98 after his run of 2026-12-24, depth 5 approved, ADR 0093
    6: { nd: 1.84, nh: 2.40, ed: 1.58, eh: 2.94, ud: 1.00, uh: 1.08, pk: 1.40, br: 0.70, bm: 0.86, bu: 0.91, bc: 0.77 }, // 2026-12-23: from depth 5, for tier III gems in every socket, ADR 0093
    7: { nd: 2.40, nh: 2.45, ed: 1.90, eh: 2.90, ud: 0.91, uh: 1.08, pk: 1.45, br: 0.60, bm: 0.86, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75 }, // 2026-12-24: after Chris' run ("sehr zäh", but too easy), ADR 0093
    8: { nd: 2.25, nh: 2.70, ed: 1.85, eh: 3.40, ud: 0.89, uh: 0.86, pk: 1.50, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75 }, // 2026-12-24: after Chris' run (no omens: a bit slow, a touch too easy), ADR 0093
  },
  // Nightmare (ADR 0131), first proposal, 2026-12-26, not played yet: the fights of Normal depth 8 for the average hero who
  // arrives at each depth (tools/curve/nightmare.mjs); trash gets a little quicker, named elites and Uber Elites stay
  1: {
    1: { nd: 4.44, nh: 4.38, ed: 3.65, eh: 8.00, ud: 0.89, uh: 0.80, pk: 1.60, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    2: { nd: 3.34, nh: 3.50, ed: 2.75, eh: 6.01, ud: 0.89, uh: 0.80, pk: 1.50, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    3: { nd: 2.99, nh: 3.22, ed: 2.46, eh: 5.07, ud: 0.89, uh: 0.77, pk: 1.45, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    4: { nd: 2.86, nh: 3.11, ed: 2.36, eh: 5.22, ud: 0.89, uh: 0.75, pk: 1.45, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    5: { nd: 2.65, nh: 3.29, ed: 2.18, eh: 5.29, ud: 0.89, uh: 0.665, pk: 1.45, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 }, // 2026-12-27: Uber Elites 5 % less life after Chris' run, ADR 0139
    6: { nd: 2.61, nh: 3.11, ed: 2.14, eh: 5.33, ud: 0.89, uh: 0.665, pk: 1.45, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 }, // 2026-12-27: the same 5 % after Chris' run ("etwas zäh", with Ironhide), ADR 0139
    7: { nd: 2.46, nh: 3.39, ed: 2.02, eh: 4.64, ud: 0.89, uh: 0.82, pk: 1.45, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    8: { nd: 2.33, nh: 3.38, ed: 1.92, eh: 4.63, ud: 0.89, uh: 0.79, pk: 1.50, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
  },
  // Judgement (ADR 0140), first proposal, 2026-12-27, not played yet: the fights of Nightmare depth 8 for the average hero who
  // arrives at each depth (tools/curve/nightmare.mjs --judgement), foes hit 5 % harder, crowds 26 %
  2: {
    1: { nd: 6.24, nh: 6.93, ed: 4.28, eh: 13.77, ud: 0.89, uh: 0.79, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    2: { nd: 4.62, nh: 5.11, ed: 3.17, eh: 9.19, ud: 0.89, uh: 0.82, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    3: { nd: 4.11, nh: 4.61, ed: 2.82, eh: 7.09, ud: 0.89, uh: 0.84, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    4: { nd: 3.89, nh: 4.42, ed: 2.67, eh: 7.57, ud: 0.89, uh: 0.74, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    5: { nd: 3.57, nh: 4.25, ed: 2.45, eh: 7.66, ud: 0.89, uh: 0.64, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    6: { nd: 3.32, nh: 4.21, ed: 2.28, eh: 7.43, ud: 0.89, uh: 0.67, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    7: { nd: 3.24, nh: 4.12, ed: 2.22, eh: 6.14, ud: 0.89, uh: 0.81, pk: 1.30, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
    8: { nd: 3.03, nh: 3.96, ed: 2.08, eh: 5.43, ud: 0.89, uh: 0.88, pk: 1.35, br: 0.60, bm: 0.83, bu: 0.91, bc: 0.77, bh: 0.85, be: 0.65, sh: 0.75, us: 0.50 },
  },
};
export const shipFor = (tier, depth) => ({ nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, ...(DEPTH_TUNE[tier]?.[depth] || {}) });

// A normal run can carry its own values per depth (dev mode, runtools.js, ADR 0087): G.run.tune['tier:depth'] =
// { nd, nh, ed, eh, ud, uh, pk, sm, om }, only what differs from the shipped tuning. `build` is what the depth in play
// was built with ({ pk, om, uq: its Unique boss, ADR 0088 }): its pack size stays until the depth is built again, or a reload would find other foes.
export const tuneKey = (tier, depth) => `${tier}:${depth}`;
export function runShip(tier, depth, tune, build) {
  const m = { ...shipFor(tier, depth), ...(tune?.[tuneKey(tier, depth)] || {}) };
  if (build) m.pk = build.pk;
  return m;
}
export const buildOf = (tier, depth, tune) => { const m = runShip(tier, depth, tune); return { pk: m.pk, om: Array.isArray(m.om) ? [...m.om] : null, ...(m.uq ? { uq: m.uq } : {}) }; };

// The difficulty curve (ADR 0067, 2026-12-21): the Normal depths 4-8 derived from the approved depths 1-3 with Balancing
// Lab simulations (tools/curve). Chris' goals: trash dies faster with every depth (the Rambo feeling back in hell), an
// elite fight lasts about as long as on depths 1-3, a hit hurts as much as on depth 3; Hunter with a fairly good gem
// set (80 % right keep / fuse calls, TRIAL.gems in trial.js). These are the raw fitted values; DEPTH_TUNE ships them
// a little harder (life and damage x HARDER in tools/curve/finish.mjs) for Chris' first test. "Curve proposal" in the
// Depth Trials panel resets a depth to these raw values.
export const DEPTH_CURVE = {
  0: {
    4: { nd: 1.50, nh: 2.87, ed: 1.26, eh: 3.78, ud: 1.00, uh: 1.44, pk: 1.30 }, // cellar: trash 1.00 s/kill, elite ~10 s, Uber ~24 s (bot)
    5: { nd: 1.59, nh: 3.00, ed: 1.33, eh: 4.62, ud: 1.00, uh: 1.49, pk: 1.35 }, // hell: trash 0.87 s/kill, elite ~10 s, Uber ~24 s (bot)
    6: { nd: 1.60, nh: 2.91, ed: 1.34, eh: 5.33, ud: 1.00, uh: 1.27, pk: 1.40 }, // hell: trash 0.76 s/kill, elite ~10 s, Uber ~24 s (bot)
    7: { nd: 1.52, nh: 2.62, ed: 1.28, eh: 4.53, ud: 1.00, uh: 1.69, pk: 1.45 }, // heaven: trash 0.66 s/kill, elite ~10 s, Uber ~24 s (bot)
    8: { nd: 1.69, nh: 3.20, ed: 1.42, eh: 6.43, ud: 1.00, uh: 1.41, pk: 1.50 }, // heaven: trash 0.57 s/kill, elite ~10 s, Uber ~24 s (bot)
  },
};
// what a trial starts from: the shipped tuning where a depth has one, else the curve's proposal
export const proposedFor = (tier, depth) => (DEPTH_TUNE[tier]?.[depth] ? shipFor(tier, depth) : { ...shipFor(tier, depth), ...(DEPTH_CURVE[tier]?.[depth] || {}) });
export const curveFor = (tier, depth) => DEPTH_CURVE[tier]?.[depth] || null;


export const TM = { on: false, m: { nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, om: null }, taken: 0, tag: null, ship: null }; // ship: the shipped tuning of the depth in play (null in the Lab); taken: hero damage since the last frame; tag: for the fight recorder

// a named elite, an Uber Elite (keybearer, crowned stairs guardian) or a gold elite
// an Uber Elite (keybearer or crowned stairs guardian): ud / uh multiply on top of the elite knobs
export const trialUber = (e) => !!(e && !e.isBoss && (e.uber || e.keybearer || e.guardian));
export const trialElite = (e) => !!(e && !e.isBoss && !e.unique && (e.named || e.elite || e.keybearer || e.guardian || e.uber));

// omens (level modifiers) the trial fixes for this depth: null = rolled as the game does (modifiers.js rollModifiers)
export const trialOmens = () => (TM.on && Array.isArray(TM.m.om) ? TM.m.om : null);


// pack size: how many foes each hall gets when a depth is built (spawnEnemiesForLevel)
// the multipliers in force: a trial's own, else the depth's shipped tuning
const cur = () => (TM.on ? TM.m : TM.ship);
export const trialPack = () => cur()?.pk ?? 1;
// Uber Elite reinforcements: x ELITES.uber.summon.count (0 = none)
export const trialSummon = () => cur()?.sm ?? 1;

// damage a foe deals to the hero: multiplier from its source (damagePlayer's src.e); no foe = a normal foe's
export function trialDmgMul(e, what) {
  const m = cur();
  if (!m || e?.isBoss || e?.unique) return 1; // the Unique bosses bring their own numbers per depth (uniques.js)
  return (trialElite(e) ? (m.ed ?? 1) * (trialUber(e) ? m.ud ?? 1 : 1) : m.nd ?? 1) * typeMul(e, what);
}
// what the depth takes off a brute's damage and a warrior Uber Elite's combo; from the depth's shipped row, also in a Depth Trial
function typeMul(e, what) {
  const s = TM.ship;
  if (s && e?.type === 'warrior' && trialUber(e) && (what === 'Strike' || what === 'Follow-up')) return s.wc ?? 1;
  if (!s || e?.type !== 'brute') return 1;
  return (s.br ?? 1) * (e.affixes?.includes('mighty') ? s.bm ?? 1 : 1) * (e.uber ? s.bu ?? 1 : 1) * (what === 'Opening charge' ? s.bc ?? 1 : 1);
}
// life multiplier a foe should carry right now
export function trialHpMul(e) {
  const m = cur();
  if (!m || !e || e.isBoss || e.unique || e.prop || e.master) return 1;
  const big = trialUber(e) ? (e.type === 'shade' ? TM.ship?.us ?? 1 : 1) : (e.type === 'brute' ? (TM.ship?.bh ?? 1) * (trialElite(e) ? TM.ship?.be ?? 1 : 1) : e.type === 'shade' ? TM.ship?.sh : 1) ?? 1; // from the shipped row, like the brutes' damage
  return (trialElite(e) ? (m.eh ?? 1) * (trialUber(e) ? m.uh ?? 1 : 1) : m.nh ?? 1) * big;
}
// bring a foe's life to the multiplier in force (on spawn, and again when the multipliers change mid-depth):
// life and max life scale together, so a wounded foe stays as wounded as it was
export function trialFitHp(e) {
  const want = trialHpMul(e), had = e._trialHp || 1;
  if (want === had || e.dead) return;
  const k = want / had;
  e.maxHp = Math.max(1, Math.round(e.maxHp * k));
  e.hp = Math.max(1, Math.min(e.maxHp, Math.round(e.hp * k)));
  e._trialHp = want;
}
