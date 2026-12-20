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
//   depth 3 after fight #347 ("engaging" with a near-ideal gem setup). bs: the Uber Elite bolt stream (ELITES.uber.stream)
//   is on where a depth lists bs: 1, else ELITES.uber.stream.on decides.
export const DEPTH_TUNE = {
  0: {
    1: { nd: 1.10, nh: 1.05, ed: 1.05, eh: 1.05, pk: 1.10 },
    2: { nd: 1.15, nh: 1.05, ed: 1.00, eh: 1.00, ud: 1.50, uh: 1.50, pk: 1.25 }, // 2026-12-20: "echt gut", Uber phase 2 + combos on
    3: { nd: 1.35, nh: 1.10, ed: 1.15, eh: 1.60, ud: 1.00, uh: 0.75, pk: 1.25, bs: 1 }, // 2026-12-20 #347: phase 2, combos, bolt stream on
  },
};
export const shipFor = (tier, depth) => ({ nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, ...(DEPTH_TUNE[tier]?.[depth] || {}) });

export const TM = { on: false, m: { nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, om: null }, taken: 0, tag: null, ship: null }; // ship: the shipped tuning of the depth in play (null in the Lab); taken: hero damage since the last frame; tag: for the fight recorder

// a named elite, an Uber Elite (keybearer, crowned stairs guardian) or a gold elite
// an Uber Elite (keybearer or crowned stairs guardian): ud / uh multiply on top of the elite knobs
export const trialUber = (e) => !!(e && !e.isBoss && (e.uber || e.keybearer || e.guardian));
export const trialElite = (e) => !!(e && !e.isBoss && (e.named || e.elite || e.keybearer || e.guardian || e.uber));

// omens (level modifiers) the trial fixes for this depth: null = rolled as the game does (modifiers.js rollModifiers)
export const trialOmens = () => (TM.on && Array.isArray(TM.m.om) ? TM.m.om : null);

// the Uber Elite mechanics a trial switches (p2: phase 2, co: combos, bs: bolt stream; 1 = on); null outside a trial
export const trialUberMech = () => (TM.on ? { p2: TM.m.p2 ?? 1, co: TM.m.co ?? 1, bs: TM.m.bs ?? 1 } : null);

// pack size: how many foes each hall gets when a depth is built (spawnEnemiesForLevel)
// the multipliers in force: a trial's own, else the depth's shipped tuning
const cur = () => (TM.on ? TM.m : TM.ship);
export const trialPack = () => cur()?.pk ?? 1;

// damage a foe deals to the hero: multiplier from its source (damagePlayer's src.e); no foe = a normal foe's
export function trialDmgMul(e) {
  const m = cur();
  if (!m || e?.isBoss) return 1;
  return trialElite(e) ? (m.ed ?? 1) * (trialUber(e) ? m.ud ?? 1 : 1) : m.nd ?? 1;
}
// life multiplier a foe should carry right now
export function trialHpMul(e) {
  const m = cur();
  if (!m || !e || e.isBoss) return 1;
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
