// Combat log hooks for the Balancing Lab (js/lab.js, ADR 0035).
// The game calls these from the few places where something happens in a fight (a hit lands, the hero is
// hurt, a skill is cast, a foe dies). They do nothing unless a lab fight is recording, so the normal game
// pays one boolean check per hook. No imports: entities.js and elites.js can use it without a cycle.
export const CL = {
  on: false,            // recording?
  clock: () => 0,       // the fight's clock (seconds of game time), set by lab.js
  events: [],
  nextId: 1,
  onNewFoe: null,       // lab.js: called once for a foe that appears during the fight (packleader followers, brood)
};

const r2 = (v) => Math.round(v * 100) / 100;

// a short, stable id for an enemy ('e1', 'e2' ...), handed out in order of first appearance
export function foeId(e) {
  if (!e) return null;
  if (e.labId) return e.labId;
  if (e.isBoss) return (e.labId = 'boss');
  e.labId = `e${CL.nextId++}`;
  if (CL.on && CL.onNewFoe) CL.onNewFoe(e);
  return e.labId;
}

export function logEvent(ev) {
  if (!CL.on) return;
  CL.events.push({ t: r2(CL.clock()), ...ev });
}

// the hero (or an omen blast) hit an enemy
export function logHit(e, dmg, type, o, lethal) {
  if (!CL.on) return;
  logEvent({ k: 'hit', by: o.by || 'hero', skill: o.skill || type, to: foeId(e), dmg, type, hp: Math.max(0, Math.round(e.hp)), ...(lethal ? { kill: true } : {}), ...(o.crit ? { crit: true } : {}) });
}

// something hurt the hero. `src` is a recap source (recap.js foeSrc); its enemy rides along as src.e
export function logHurt(src, raw, dmg, extra, p) {
  if (!CL.on) return;
  logEvent({ k: 'hurt', from: src?.e ? foeId(src.e) : null, who: src?.who || 'Unknown', what: src?.what || 'Hit', raw: r2(raw), dmg, ...extra, hp: Math.max(0, Math.round(p.hp)), mana: Math.round(p.mana) });
}

// the hero cast or used something; mana is what is left afterwards
export function logCast(skill, p, extra = {}) {
  if (!CL.on) return;
  logEvent({ k: 'cast', skill, ...extra, hp: Math.round(p.hp), mana: Math.round(p.mana) });
}
