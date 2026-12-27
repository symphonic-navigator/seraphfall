// In-page helpers for the difficulty curve study (ADR 0067). Injected into the game page by curve.mjs; builds
// Balancing Lab fights that stand for a depth of a real run and runs them with the bot.
//
//   trash  one hall pack as spawnEnemiesForLevel rolls it: min(10, 3-4 + threat x 0.6) foes x pack size,
//          the depth's roster (rollEnemyType), its biome skin
//   elite  one named elite with the depth's affix count (ELITES.affixes), alone
//   uber   one Uber Elite (keybearer: rolled affixes, +1, ELITES.uber multipliers), alone
// Multipliers m = { nd, nh, ed, eh, ud, uh, pk } as in trialmul.js; they go on the placed foes as the Lab's
// per-foe life / damage multipliers.
(() => {
  const BIOME_AT = [null, 'forest', 'forest', 'cellar', 'cellar', 'hell', 'hell', 'heaven', 'heaven'];
  const AFFIX_KEYS = ['swift', 'mighty', 'stoneskin', 'warded', 'regenerating', 'searing', 'blinking', 'volatile', 'packleader'];
  const threat = (L) => (L === 1 ? 2.25 : L + 2);
  const biomeTier = (L) => (L <= 2 ? 0 : L <= 6 ? 1 : 2);
  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // data.js rollEnemyType with a given random stream
  function rollType(L, rnd) {
    const T = threat(L);
    const w = [['swarmer', 3], ['warrior', 2.4], ['shade', T >= 2 ? 0.9 : 0.5], ['caster', T >= 4 ? 1.9 : T >= 2 ? 1.6 : 0.9]];
    if (T >= 2) w.push(['brute', T === 2 ? 0.45 : 0.9 + T * 0.08]);
    let r = rnd() * w.reduce((s, x) => s + x[1], 0);
    for (const [k, v] of w) if ((r -= v) <= 0) return k;
    return 'swarmer';
  }
  const M = (m) => ({ nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, ...(m || {}) });

  // the hero carried into depth d: trial.js defaultSet (level, picks, il = d-1, roll 1.12, rings/amulet) with the
  // gem tiers of the 80 % model (gemset.json): gems = { main: [t], off: [t, t], armor: [t, t, t] }, colours as
  // gearsim picks them (sapphire bow, topaz quiver, ruby armor)
  const COL = { main: 'sapphire', off: 'topaz', armor: 'ruby' };
  function hero(d, gems) {
    if (d === 1) return { ...window.__lab.defaultCharacter('bow'), lvl: 1 };
    const ch = window.__trial.defaultSet('bow', d, 0);
    if (gems) for (const g of ['main', 'off', 'armor']) ch.gear[g].gems = (gems[g] || []).map((t) => (t > 0 ? { c: COL[g], t } : null)).filter(Boolean);
    return ch;
  }
  function trash(d, m, seed) {
    m = M(m);
    const rnd = mulberry32(seed * 7919 + d);
    const T = threat(d);
    const n = Math.max(1, Math.round(Math.min(10, 3 + Math.floor(rnd() * 2) + Math.floor(T * 0.6)) * m.pk));
    const foes = [];
    for (let i = 0; i < n; i++) {
      foes.push({ type: rollType(d, rnd), x: 15 + rnd() * 10, z: 3 + rnd() * 14, hp: m.nh, dmg: m.nd });
    }
    return { ...window.__lab.defaultSituation(), arena: { w: 30, h: 20, biome: BIOME_AT[d], pillars: [[11, 6], [11, 14]] }, depth: d, hero: { x: 3, z: 10 }, foes };
  }
  function elite(d, m, seed, uber, as) { // as: the Uber Elite's type, else a warrior or a brute like the keybearer
    m = M(m);
    const rnd = mulberry32(seed * 104729 + d * 31 + (uber ? 7 : 0));
    const n = biomeTier(threat(d)) + 1;
    let type = rollType(d, rnd); if (type === 'swarmer' && rnd() < 0.6) type = rollType(d, rnd);
    const pool = AFFIX_KEYS.slice(), affixes = [];
    for (let i = 0; i < n; i++) affixes.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    const foe = uber
      ? { type: as || (rnd() < 0.5 ? 'warrior' : 'brute'), x: 20, z: 10, keybearer: true, hp: m.eh * m.uh * (as === 'shade' ? m.us ?? 1 : 1), dmg: m.ed * m.ud }
      : { type, x: 20, z: 10, elite: { affixes }, hp: m.eh, dmg: m.ed };
    return { ...window.__lab.defaultSituation(), arena: { w: 30, h: 20, biome: BIOME_AT[d], pillars: [[11, 6], [11, 14]] }, depth: d, hero: { x: 3, z: 10 }, foes: [foe] };
  }
  // what hurt the hero, by source, and how low the life got
  function hits(log) {
    const by = {}, max = log.hero?.maxHp || 1; let low = 1, top = 0, topBy = '';
    for (const e of log.events) if (e.k === 'hurt') { by[e.what] = (by[e.what] || 0) + e.dmg; low = Math.min(low, e.hp / max); if (e.dmg / max > top) { top = e.dmg / max; topBy = e.what; } }
    return { by, low, top, topBy };
  }
  // one Unique boss (ADR 0088) in a room of the size of its lair
  const unique = (d, id, m) => ({ ...window.__lab.defaultSituation(), arena: { w: 17, h: 15, biome: BIOME_AT[d], pillars: [] }, depth: d, hero: { x: 3, z: 7 }, foes: [{ unique: id, x: 11, z: 7, hp: m?.hp || 1, dmg: m?.dmg || 1 }] });
  // run `seeds` fights of one kind; returns per-fight results
  function batch({ d, m, kind, seeds, gems, id, character, tier = 0, sitTier = 0, skill = 'average', maxTime = 120 }) {
    const ch = character || (tier ? window.__trial.defaultSet('bow', d, tier) : hero(d, gems));
    const out = [];
    for (const seed of seeds) {
      const sit = kind === 'unique' ? { ...unique(d, id, m), tier } : kind === 'trash' ? trash(d, m, seed) : elite(d, m, seed, kind.startsWith('uber'), kind.split('-')[1]);
      if (sitTier) sit.tier = sitTier; // the difficulty's own life, damage and speed, and awakened gems
      const log = window.__lab.run({ character: ch, situation: sit, seed, bot: { skill }, maxTime });
      const r = log.result;
      out.push({ seed, outcome: r.outcome, time: r.time, taken: r.taken, maxHp: r.maxHp ?? log.hero?.maxHp, hp: r.hp, kills: r.kills, foes: sit.foes.length, dealt: r.dealt, leeched: r.leeched || 0, healed: r.healed || 0, ...(kind === 'unique' ? hits(log) : {}) });
    }
    return out;
  }
  // the hero's gear sheet (gearsim): dps, ehp, life ...
  const sheet = (d, gems) => { const s = window.__lab.gearSheet(hero(d, gems)); return { dps: s.dps, ehp: s.ehp, life: s.life, dr: s.dr, alpha: s.alpha }; };
  // a hero's gear sheet as if on difficulty `tier` (Seraphic gems and better awaken there)
  const sheetOn = async (ch, tier, target) => {
    const D = await import('/js/data.js'), t0 = D.RUN.tier;
    D.RUN.tier = tier; D.RUN.diff = D.DIFFICULTIES[tier];
    try { const x = window.__lab.gearSheet(ch, target ? { target } : undefined); return { dps: x.dps, ehp: x.ehp, life: x.life, dr: x.dr }; } finally { D.RUN.tier = t0; D.RUN.diff = D.DIFFICULTIES[t0]; }
  };
  window.__curve = { hero, trash, elite, batch, sheet, sheetOn };
})();
