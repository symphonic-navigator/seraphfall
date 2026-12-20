// Depth Trials (ADR 0059): the four foe multipliers of the trial in play, kept in a module with no imports so
// entities.js can read them without an import cycle. trial.js sets them; with no trial running every
// multiplier is 1 and the game is exactly the game as it ships.
//
//   nd  damage dealt by normal foes        nh  life of normal foes
//   ed  damage dealt by elites (named elites and Uber Elites)   eh  life of elites
// The Archon is left out: it has its own BOSS knobs in the Balancing Lab (tuning.js).
export const TM = { on: false, m: { nd: 1, nh: 1, ed: 1, eh: 1, pk: 1, om: null }, taken: 0, tag: null }; // taken: hero damage since the last frame; tag: for the fight recorder

// a named elite, an Uber Elite (keybearer, crowned stairs guardian) or a gold elite
export const trialElite = (e) => !!(e && !e.isBoss && (e.named || e.elite || e.keybearer || e.guardian || e.uber));

// omens (level modifiers) the trial fixes for this depth: null = rolled as the game does (modifiers.js rollModifiers)
export const trialOmens = () => (TM.on && Array.isArray(TM.m.om) ? TM.m.om : null);

// pack size: how many foes each hall gets when a depth is built (spawnEnemiesForLevel)
export const trialPack = () => (TM.on ? TM.m.pk ?? 1 : 1);

// damage a foe deals to the hero: multiplier from its source (damagePlayer's src.e); no foe = a normal foe's
export function trialDmgMul(e) {
  if (!TM.on || e?.isBoss) return 1;
  return trialElite(e) ? TM.m.ed : TM.m.nd;
}
// life multiplier a foe should carry right now
export function trialHpMul(e) {
  if (!TM.on || !e || e.isBoss) return 1;
  return trialElite(e) ? TM.m.eh : TM.m.nh;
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
