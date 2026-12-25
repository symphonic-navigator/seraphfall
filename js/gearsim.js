// The gear simulator (ADR 0051): what a character's gear adds up to, worked out from the game's own numbers
// instead of fought out. Chris, 2026-12-20: "I put my gear together like in the inventory: what DPS do I have?
// And which gems are how good, per class?" Two parts:
//
//   gearSheet(ch)     the sheet of one character spec (lab.js format): damage per second (basic attack alone and
//                     the full rotation with skills on cooldown as far as the mana lasts), alpha strike (the
//                     hardest single blow), every skill's hit, life, armor, effective life, sustain, mana, speed
//   gemStudy(ch, t)   every gem colour of tier t put into each socket group (weapon, off hand, armor) in turn,
//                     the rest of the gear as it is: what that colour adds over an empty group
//
// The sheet runs the real computeStats(), weaponDamage(), spellDamage() on a stand-in hero (G.player is swapped
// for the moment of the call), so every tuning table, gem number and experiment counts as it does in a fight.
// The rotation is a model, not a fight: one target, always in reach, no misses, no dodging; the Blade's combo
// chains without a break, the Hunter and the Mystic hold their attack. Skills are fired on cooldown in order of
// damage per mana until the mana income (regen + mana on hit) is spent. Situational boosts are left out and
// named in `notes` (Hunter Fury, the trap's +32 % on held elites, the Blade's riposte, extra targets).
import { G } from './state.js';
import { PLAYER, PATHS, GEM_SPEC, HERO_ORDER, HEROES, ENEMIES, JEWEL } from './data.js';
import { computeStats, weaponDamage, spellDamage, mainSwingTime, weaponSpeed } from './entities.js';
import { characterKit, resolveExperiment } from './lab.js';
import { useExperiment, currentExperiment } from './tuning.js';
import { resChances, RES_PROCS, RES_NAMES } from './resonance.js';
import { multishotCost, scarceMana } from './scarcemana.js';

// colour order everywhere (Chris, 2026-12-20): red, green, yellow, violet, blue
export const SIM_COLOURS = ['ruby', 'emerald', 'topaz', 'amethyst', 'sapphire'].filter((c) => GEM_SPEC[c]);
// socket groups of a character: gear slot, sockets, socket kind for the gem's numbers
export const SOCKET_GROUPS = [
  { id: 'main', label: 'Weapon', n: 1 },
  { id: 'off', label: 'Off hand', n: 2 },
  { id: 'armor', label: 'Armor', n: 3 },
];
const pathTune = (path) => (path === 'sword' ? PLAYER.blade : path === 'bow' ? PLAYER.hunter : PLAYER.mystic);
// what crits add to damage on average (ADR 0060); a chance above 100 % can't crit more than every hit
export const critAvg = (s) => 1 + Math.min(1, s.critChance || 0) * ((s.critMul || 1) - 1);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

// run fn with a stand-in hero built from the character spec (and its experiment), then put everything back
function withHero(ch, fn) {
  const real = G.player, prevExp = currentExperiment();
  const exp = resolveExperiment(ch.experiment ?? null);
  try {
    useExperiment(exp);
    const path = PATHS[ch.path] ? ch.path : 'sword';
    const kit = characterKit(ch, path);
    const hero = ch.hero && HEROES[ch.hero]?.path === path ? ch.hero : HERO_ORDER.find((h) => HEROES[h].path === path);
    G.player = {
      path, hero, lvl: kit.lvl, picks: kit.picks, eq: kit.eq, bag: [], hp: 1e9, mana: 1e9, model: {},
      pos: { x: 0, y: 0, z: 0 }, momentumT: 0, furyT: 0,
    };
    computeStats();
    return fn(G.player);
  } finally {
    G.player = real;
    useExperiment(prevExp);
  }
}

// Skills of a path, single target: dmg per use (power and mythic included), cd, mana cost, time it takes from
// the basic attack, hits that trigger on-hit effects, `src` 'main' (weapon hit: life steal, mana on hit) or
// 'spell' (spell life steal). Basic attack: dmg and hits per second.
// `tgt`: what the target takes from physical and mythic damage ({ phys: 1 - resPhys, myth }, 1 and 1 = neutral)
function kitOf(p, tgt) {
  const s = p.stats, power = pathTune(p.path).power;
  // a weapon hit: physical (wand bolts: mythic) + the mythic share, against the target's resistances
  // critical hits (ADR 0060) as their average: every hit and spell gains chance x (multiplier - 1)
  const eb = critAvg(s);
  const myth = eb * (p.path === 'magic' ? tgt.myth * (1 + (s.mythic.main || 0)) : tgt.phys + (s.mythic.main || 0) * tgt.myth);
  const W = weaponDamage('main') * power;
  const out = { basic: null, skills: [], alpha: 0, alphaName: '', notes: [] };
  if (p.path === 'sword') {
    const t = mainSwingTime(), cycle = t * 3.25; // three swings, the finisher takes 1.25 x
    const wave = s.resonant ? W * 1.8 * 0.8 * myth : 0;
    const perCycle = W * 3.8 * myth + wave;
    out.basic = { name: `${p.eq.main.kind === 'axe' ? 'Axe' : 'Sword'} combo`, dps: perCycle / cycle, hitsPerSec: (3 + (wave ? 1 : 0)) / cycle,
      hit: W * myth, detail: `${r1(W * myth)} / ${r1(W * myth)} / ${r1(W * 1.8 * myth)}${wave ? ` + wave ${r1(wave)}` : ''} every ${r2(cycle)} s` };
    const c = PLAYER.cleave, ch = PLAYER.charge, X = PLAYER.chargeX;
    out.skills.push({ id: 'cleave', name: 'Cleave', dmg: W * c.dmg * myth, cd: c.cd, cost: s.cleaveCost, time: c.time / s.atkSpd.main, hits: 1, src: 'main' });
    out.skills.push({ id: 'charge', name: 'Shield Charge (rush + slam)', dmg: W * (ch.dmg + X.slam.dmg) * myth, cd: ch.cd, cost: s.chargeCost, time: ch.time, hits: 2, src: 'main',
      buff: { t: X.after.t, dmg: X.after.dmg, name: 'Momentum' } });
    out.alpha = Math.max(W * 1.8 * myth, W * (ch.dmg + X.slam.dmg) * myth);
    out.alphaName = W * 1.8 >= W * (ch.dmg + X.slam.dmg) ? 'combo finisher' : 'Shield Charge';
    out.notes.push('Riposte (perfect block, x1.5) and hurled foes hitting walls are left out.');
  } else if (p.path === 'bow') {
    const iv = PLAYER.bowCd / weaponSpeed('main');
    // Resonance procs (ADR 0076) as their average: only Detonation adds to one target (its bonus on the arrow's foe)
    const rc = resChances(s, p.path), det = 1 + rc.detonate * PLAYER.resonance.detonate.bonus;
    const procs = RES_PROCS.filter((k) => rc[k] > 0).map((k) => `${RES_NAMES[k]} ${Math.round(rc[k] * 100)} %`).join(', ');
    out.basic = { name: p.eq.main.kind === 'crossbow' ? 'Crossbow bolts' : 'Arrows', dps: W * myth * det / iv, hitsPerSec: 1 / iv, hit: W * myth,
      detail: `${r1(W * myth)} every ${r2(iv)} s${procs ? ` (Resonance procs: ${procs})` : ''}` };
    const ms = PLAYER.multishot;
    out.skills.push({ id: 'multishot', name: 'Multishot (1 arrow on one target)', dmg: W * ms.dmg * myth * det, cd: ms.cd / s.atkSpd.main, cost: multishotCost(s), time: 0, hits: 1, src: 'main',
      pack: W * ms.dmg * myth * det * ms.arrows });
    if (procs) out.notes.push('Pierce and Chain add nothing on one target; Detonation is counted at its average.');
    if (s.resonant) out.notes.push(`Triple Shot (${Math.round(PLAYER.resonance.triple.chance * 100)} % of shots fire two more arrows to the sides) only adds in a pack and is left out.`);
    out.alpha = W * myth; out.alphaName = p.eq.main.kind === 'crossbow' ? 'crossbow bolt' : 'arrow';
    out.notes.push(`Fury (+${Math.round(PLAYER.fury.dmg * 100)} % for ${PLAYER.fury.t} s after rolling out of a red attack) and the trap's +32 % on held elites are left out.`);
  } else {
    const iv = PLAYER.boltCd / s.atkSpd.main;
    out.basic = { name: 'Wand bolts', dps: W * myth / iv, hitsPerSec: 1 / iv, hit: W * myth, detail: `${r1(W * myth)} every ${r2(iv)} s` };
    const S = spellDamage() * power * tgt.myth * eb;
    const split = s.resonant ? 0.5 : 0; // Resonance: the burst splits into 3 at half damage, one of them on the same target
    out.skills.push({ id: 'burst', name: `Burst${split ? ' (+1 split on one target)' : ''}`, dmg: S * (1 + split), cd: PLAYER.mystic.spellCd, cost: s.spellCost, time: 0, hits: 0, src: 'spell',
      pack: S * (1 + (s.resonant ? 1.5 : 0)) });
    out.skills.push({ id: 'nova', name: 'Arcane Nova', dmg: S * PLAYER.novaMul, cd: PLAYER.novaCd, cost: s.novaCost, time: 0, hits: 0, src: 'spell' });
    out.alpha = S * (1 + split); out.alphaName = 'Burst';
  }
  return out;
}

// the rotation: how often each skill is used per second within the mana income, and the damage per second
function rotation(p, kit) {
  const s = p.stats;
  // worth of one use: its own hit, plus what its after-buff adds to the basic attack while it lasts
  const worth = (k) => k.dmg + (k.buff ? k.buff.t * k.buff.dmg * kit.basic.dps : 0);
  const skills = kit.skills.map((k) => ({ ...k, rate: 0 })).sort((a, b) => worth(b) / Math.max(1, b.cost) - worth(a) / Math.max(1, a.cost));
  const scarce = scarceMana(p.path); // then only the normal shots bring mana (scarcemana.js)
  let res = null;
  for (let it = 0; it < 8; it++) {
    const busy = skills.reduce((t, k) => t + k.rate * k.time, 0);
    const basicShare = Math.max(0, 1 - busy);
    const hits = kit.basic.hitsPerSec * basicShare + skills.reduce((h, k) => h + k.rate * (k.src === 'main' && !(scarce && k.id === 'multishot') ? k.hits : 0), 0);
    const income = s.manaRegen + (s.manaOnHit.main || 0) * hits;
    let left = income;
    for (const k of skills) {
      // a skill that takes the hero's time (Cleave) and deals less on one target than the basic attack would in
      // that time is left out: on one foe it costs damage (it is for crowds)
      if (k.time > 0 && worth(k) < kit.basic.dps * k.time) { k.rate = 0; k.skip = true; continue; }
      const want = 1 / k.cd;
      k.rate = k.cost > 0 ? Math.max(0, Math.min(want, left / k.cost)) : want;
      left -= k.rate * k.cost;
    }
    // Momentum (the charge's after-buff) lifts every weapon hit while it lasts
    const buff = skills.reduce((m, k) => m + (k.buff ? Math.min(1, k.rate * k.buff.t) * k.buff.dmg : 0), 0);
    const basicDps = kit.basic.dps * basicShare * (1 + buff);
    const parts = skills.map((k) => ({ id: k.id, name: k.name, dps: k.rate * k.dmg * (k.src === 'main' ? 1 + buff : 1), perMin: k.rate * 60, onCd: k.rate >= 1 / k.cd - 1e-9, skip: !!k.skip }));
    const mainDps = basicDps + parts.filter((x, i) => skills[i].src === 'main').reduce((a, x) => a + x.dps, 0);
    const spellDps = parts.filter((x, i) => skills[i].src === 'spell').reduce((a, x) => a + x.dps, 0);
    res = { dps: mainDps + spellDps, basicDps, parts, mainDps, spellDps, income, manaLeft: left, hitsPerSec: hits, buff };
  }
  return res;
}

// the whole sheet of a character spec
// targets to measure against: neutral, or one of the foe types with its resistances (ENEMIES resPhys / myth)
export const SIM_TARGETS = { neutral: { name: 'Neutral target', phys: 1, myth: 1 },
  tough: { name: 'Elite or Unique boss: jewellery gems at a third, life steal at half', phys: 1, myth: 1, jewel: JEWEL.eliteShare, leech: PLAYER.leech.elite },
  ...Object.fromEntries(Object.entries(ENEMIES).map(([k, e]) => [k, { name: k[0].toUpperCase() + k.slice(1), phys: 1 - (e.resPhys || 0), myth: e.myth ?? 1 }])) };
// the whole sheet of a character spec; o.target: a SIM_TARGETS key
export function gearSheet(ch, o = {}) {
  const tgt = SIM_TARGETS[o.target] || SIM_TARGETS.neutral;
  return withHero(ch, (p) => sheetOf(p, tgt));
}
// The sheet of the hero in play, as worn right now (the upgrade gain floaters, js/gains.js). A stand-in copy of
// the real hero is measured, so nothing of the real one (life, mana, model, buffs) is touched.
export function liveSheet(o = {}) {
  const real = G.player;
  if (!real?.eq?.main || !real.stats) return null;
  const tgt = SIM_TARGETS[o.target] || SIM_TARGETS.neutral;
  try {
    G.player = { path: real.path, hero: real.hero, lvl: real.lvl, picks: real.picks, eq: { ...real.eq }, bag: [], hp: 1e9, mana: 1e9,
      model: {}, pos: real.pos, momentumT: 0, furyT: 0 };
    computeStats();
    return sheetOf(G.player, tgt);
  } finally { G.player = real; }
}
function sheetOf(p, tgt) {
  // jewellery gems (ADR 0077): in full against a normal foe, at the target's share against a tough one. They go into the
  // stand-in hero's own stats here, so every number below has them
  const s = p.stats, j = s.j, sh = tgt.jewel ?? 1, jd = 1 + j.dmg * sh;
  s.critChance += j.critChance * sh; s.critMul += j.critMul * sh;
  const kit = kitOf(p, { ...tgt, phys: tgt.phys * jd, myth: tgt.myth * jd }), rot = rotation(p, kit);
  const dr = s.armor / (s.armor + 60);
  const steal = (rot.mainDps * (s.lifesteal.main || 0) + rot.spellDps * (s.lifesteal.spell || 0)) * (tgt.leech ?? 1);
  const heal = Math.round(s.maxHp * PLAYER.healFrac * (p.path === 'magic' ? PLAYER.mystic.heal : 1));
  return {
    path: p.path, pathName: PATHS[p.path].name, lvl: p.lvl,
    dps: r1(rot.dps), basicDps: r1(kit.basic.dps), basic: { ...kit.basic, dps: r1(kit.basic.dps), hit: r1(kit.basic.hit), hitsPerSec: r2(kit.basic.hitsPerSec) },
    // alpha strike without and with a crit (kit numbers carry the crit average, taken out again here)
    alpha: r1(kit.alpha / critAvg(s)), critAlpha: r1(kit.alpha / critAvg(s) * s.critMul), alphaName: kit.alphaName,
    critChance: r2(Math.min(1, s.critChance)), critMul: r2(s.critMul), critAvg: r2(critAvg(s)),
    skills: kit.skills.map((k) => {
      const part = rot.parts.find((x) => x.id === k.id);
      return { id: k.id, name: k.name, hit: r1(k.dmg), pack: k.pack ? r1(k.pack) : undefined, cd: r2(k.cd), cost: k.cost, perMin: r1(part.perMin), dps: r1(part.dps), onCd: part.onCd, skip: part.skip };
    }),
    momentum: rot.buff ? r2(rot.buff) : 0,
    life: s.maxHp, armor: s.armor, dr: r2(dr), ehp: Math.round(s.maxHp / (1 - dr)),
    regen: r2(s.regen), steal: r1(steal), heal, healCd: PLAYER.healCd[p.path], healCost: s.healCost,
    sustain: r1(s.regen + steal),
    mana: s.maxMana, manaRegen: r2(s.manaRegen), manaOnHit: r2(s.manaOnHit.main || 0), manaIn: r1(rot.income), manaSpare: r1(rot.manaLeft),
    speed: r2(s.speed), dodgeCd: r2(s.dodgeCd),
    mul: { weapon: r2(s.mul.main), magic: r2(s.mul.magic) }, atkSpd: r2(s.atkSpd.main), mythic: r2(s.mythic.main || 0),
    lifesteal: r2(s.lifesteal.main || 0), spellSteal: r2(s.lifesteal.spell || 0), spellArea: r2(s.spellArea), costMul: r2(s.costMul),
    resonance: s.resonance, resonant: !!s.resonant, power: pathTune(p.path).power, target: tgt.name, notes: kit.notes,
  };
}

const clone = (o) => JSON.parse(JSON.stringify(o));
// the same character with every socket of one group filled with one gem (null: emptied); a raw item from a
// save keeps its numbers and gets the gems as game items
let rawId = 1e9;
const rawGem = (g) => ({ id: rawId++, kind: 'gem', gem: g.c, ...(g.c2 ? { gem2: g.c2, legendary: true } : {}), t: g.t, il: 1, name: 'sim gem' });
const socketsOf = (g, id) => (g.item ? (g.item.gems || []).length : SOCKET_GROUPS.find((x) => x.id === id).n);
function withGroup(ch, id, gem) {
  const c = clone(ch), g = c.gear[id];
  if (!g) return c;
  const n = socketsOf(g, id);
  if (g.item) g.item.gems = Array.from({ length: n }, () => (gem ? rawGem(gem) : null));
  else g.gems = Array.from({ length: n }, () => (gem ? { ...gem } : null));
  return c;
}
const pct = (a, b) => (b > 0 ? r1((a / b - 1) * 100) : 0);
// what changes from sheet `a` (without) to sheet `b` (with)
function delta(a, b) {
  return {
    dps: pct(b.dps, a.dps), alpha: pct(b.alpha, a.alpha), ehp: pct(b.ehp, a.ehp),
    sustain: r1(b.sustain - a.sustain), manaIn: r1(b.manaIn - a.manaIn), speed: pct(b.speed, a.speed), dodge: pct(a.dodgeCd, b.dodgeCd),
    dpsAbs: r1(b.dps - a.dps), ehpAbs: b.ehp - a.ehp,
  };
}
// every colour (and optional legendary pairs) of tier t in each socket group, against that group left empty
export function gemStudy(ch, t = 1, o = {}) {
  const colours = o.colours || SIM_COLOURS;
  const gems = colours.map((c) => (Array.isArray(c) ? { c: c[0], c2: c[1], t } : { c, t }));
  const groups = SOCKET_GROUPS.filter((g) => ch.gear?.[g.id]);
  const so = { target: o.target };
  const out = { path: ch.path, t, target: (SIM_TARGETS[o.target] || SIM_TARGETS.neutral).name, base: gearSheet(ch, so), groups: [] };
  for (const g of groups) {
    const empty = gearSheet(withGroup(ch, g.id, null), so);
    out.groups.push({
      id: g.id, label: g.label, n: socketsOf(ch.gear[g.id], g.id), empty: { dps: empty.dps, ehp: empty.ehp },
      rows: gems.map((gem) => {
        const sh = gearSheet(withGroup(ch, g.id, gem), so);
        return { gem, d: delta(empty, sh) };
      }),
    });
  }
  return out;
}
