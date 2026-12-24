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
//   blow: the hardest own hit of an elite, before ed and the share of the single attack (charge x1.3, follow-up x0.8).
//   Brute, elite, mighty and Uber bonuses multiply, and fight #1166 (2026-12-24) ended a full-life hero with one blow.
//   Set so that an elite's strike costs a hero in the depth's normal gear at most about half the life, and even an
//   opening charge under the Glass Cannon omen is survived from full life (ADR 0093). Lighter elites stay below it.
//   top: depths 2-4, tuned by hand, keep their feel and only get a ceiling: the most one blow of an elite may do before
//   armor, all bonuses and omens included. About 90 % of the life of a hero who has just arrived, so no single blow
//   kills from full life. Without Glass Cannon only a brute Uber Elite on depth 2 ever reaches it. Depth 1 needs none (86 % at worst).
export const DEPTH_TUNE = {
  0: {
    1: { nd: 1.10, nh: 1.05, ed: 1.05, eh: 1.05, pk: 1.10 },
    2: { nd: 1.15, nh: 1.05, ed: 1.00, eh: 1.00, ud: 1.50, uh: 1.50, pk: 1.25, top: 138 }, // 2026-12-20: "echt gut", Uber phase 2 + combos on
    3: { nd: 1.35, nh: 1.10, ed: 1.15, eh: 1.60, ud: 1.00, uh: 0.75, pk: 1.25, top: 187 }, // 2026-12-20 #347
    4: { nd: 1.63, nh: 1.76, ed: 1.42, eh: 1.95, ud: 1.00, uh: 1.09, pk: 1.30, top: 257 }, // 2026-12-23: Chris' live values from his run (less life, more damage), ADR 0093
    5: { nd: 1.96, nh: 2.44, ed: 1.68, eh: 2.56, ud: 1.00, uh: 1.04, pk: 1.35, blow: 90 }, // 2026-12-23: Chris' live values from his run (fights #1048-#1057), ADR 0093
    6: { nd: 1.84, nh: 2.40, ed: 1.58, eh: 2.94, ud: 1.00, uh: 1.08, pk: 1.40, blow: 99 }, // 2026-12-23: from depth 5, for tier III gems in every socket, ADR 0093
    7: { nd: 2.00, nh: 3.00, ed: 1.72, eh: 3.25, ud: 1.00, uh: 0.96, pk: 1.45, blow: 95 }, // 2026-12-23: from depth 5, for tier IV gems in every socket, ADR 0093
    8: { nd: 1.92, nh: 3.45, ed: 1.65, eh: 3.40, ud: 1.00, uh: 0.96, pk: 1.50, blow: 105 }, // 2026-12-23: from depth 5, for tier IV gems in every socket, ADR 0093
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
export function trialDmgMul(e) {
  const m = cur();
  if (!m || e?.isBoss || e?.unique) return 1; // the Unique bosses bring their own numbers per depth (uniques.js)
  return trialElite(e) ? (m.ed ?? 1) * (trialUber(e) ? m.ud ?? 1 : 1) * blowCap(e) : m.nd ?? 1;
}
// the depth's `blow` limit as a factor (1 = below it). Taken from the depth, also in a Depth Trial, and applied before
// ed / ud, so raising those by hand still makes every elite hit harder.
const blowCap = (e) => { const b = TM.ship?.blow; return b && e.dmg > b ? b / e.dmg : 1; };
// the depth's `top` ceiling for one blow of an elite; damagePlayer asks with the damage after omens, before armor
export const blowTop = (e, raw) => { const b = TM.ship?.top; return b && raw > b && trialElite(e) ? b : raw; };
// life multiplier a foe should carry right now
export function trialHpMul(e) {
  const m = cur();
  if (!m || !e || e.isBoss || e.unique || e.prop || e.master) return 1;
  return trialElite(e) ? (m.eh ?? 1) * (trialUber(e) ? m.uh ?? 1 : 1) : m.nh ?? 1;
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
